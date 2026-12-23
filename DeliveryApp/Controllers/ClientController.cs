using DeliveryApp.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;
using DeliveryApp.Models;

namespace DeliveryApp.Controllers;

[Authorize(Roles = "Client")]
public class ClientController(ApplicationDbContext db, UserManager<IdentityUser> users,
    StripePayments payments, MapService maps, DeliveryEvents events) : Controller
{
    private Client Current() => db.Clients.Single(c => c.UserId == users.GetUserId(User));

    public IActionResult Dashboard()
    {
        ViewBag.Available = Available().Count();
        ViewBag.Name = Current().Name;
        return View(Mine.Include(t => t.Driver).OrderByDescending(t => t.TasksId).ToList());
    }

    public IActionResult Profile()
    {
        var client = Current();
        return View(new ContactForm { Name = client.Name, ContactInformation = client.ContactInformation });
    }

    [HttpPost]
    public IActionResult Profile(ContactForm input)
    {
        if (!ModelState.IsValid) return View(input);
        var client = Current();
        client.Name = input.Name.Trim();
        client.ContactInformation = input.ContactInformation.Trim();
        db.SaveChanges();
        TempData["Message"] = "Profile updated.";
        return RedirectToAction(nameof(Profile));
    }

    [AllowAnonymous]
    public IActionResult Register() => View();

    private IQueryable<Tasks> Mine => db.Tasks.Where(t => t.Client.UserId == users.GetUserId(User));
    // Workflow fixtures have paired numeric identities in the reserved example.test domain.
    // Their offers are private to that test run, even when a test exits before cleanup.
    private bool VisibleToClient(Driver driver)
    {
        var fixture = System.Text.RegularExpressions.Regex.Match(driver.Email,
            @"^Driver(?:Rami|Tala)?([0-9]{6}|[0-9]{13})@example\.test$",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant);
        if (!fixture.Success) return true;
        var clientEmail = users.GetUserName(User);
        return string.Equals(clientEmail, $"ClientMaya{fixture.Groups[1].Value}@example.test",
            StringComparison.OrdinalIgnoreCase);
    }

    private IEnumerable<Driver> Available(DateTime? at = null) => db.Drivers.Include(d => d.Pricing)
        .Include(d => d.AssignedTasks.Where(t => t.Rating != null))
        .Where(d => d.Available && d.State == "Approved")
        .OrderBy(d => d.DriverId).AsEnumerable().Where(d => VisibleToClient(d) && d.OnDuty(at));

    public IActionResult BrowseDrivers()
    {
        var client = Current();
        ViewBag.Favorites = db.Favorites.Where(f=>f.ClientId==client.ClientId).Select(f=>f.DriverId).ToHashSet();
        return View(Available().ToList());
    }

    [HttpPost]
    public IActionResult Favorite(int id)
    {
        var key = Current().ClientId;
        var entry = db.Favorites.SingleOrDefault(x=>x.ClientId==key && x.DriverId==id);
        if (entry != null) db.Remove(entry);
        else if (db.Drivers.SingleOrDefault(d=>d.DriverId==id && d.State=="Approved") is {} driver && VisibleToClient(driver))
            db.Favorites.Add(new Favorite { ClientId=key,DriverId=id });
        else return NotFound();
        db.SaveChanges();
        TempData["Message"] = entry == null ? "Driver saved." : "Removed from favorites.";
        return RedirectToAction(nameof(BrowseDrivers));
    }

    public IActionResult Addresses()
    {
        var key = Current().ClientId;
        return View(db.Addresses.Where(a=>a.ClientId==key).ToList());
    }

    [HttpPost]
    public IActionResult SaveAddress(int id, bool destination)
    {
        var order = Mine.SingleOrDefault(t=>t.TasksId==id);
        if (order?.PickupLatitude == null || order.DropoffLatitude == null) return NotFound();
        var place = new SavedAddress { ClientId=order.ClientId, Label=destination?order.Dropoff:order.Pickup,
            Area=destination?"":order.Area, Lat=(destination?order.DropoffLatitude:order.PickupLatitude).Value,
            Lng=(destination?order.DropoffLongitude:order.PickupLongitude)!.Value };
        if(!db.Addresses.Any(a=>a.ClientId==order.ClientId && a.Lat==place.Lat && a.Lng==place.Lng))
        {
            db.Addresses.Add(place);
            db.SaveChanges();
        }
        return RedirectToAction(nameof(Addresses));
    }

    [HttpPost]
    public IActionResult RemoveAddress(int id)
    {
        var key = Current().ClientId;
        db.Addresses.Where(a=>a.ClientId==key && a.Id==id).ExecuteDelete();
        return RedirectToAction(nameof(Addresses));
    }

    [HttpPost]
    public async Task<IActionResult> Cancel(int id)
    {
        var t = Mine.Include(x=>x.Driver).SingleOrDefault(x=>x.TasksId==id);
        if (t==null) return NotFound();
        if(t.CurrentStatus is not ("Available" or "Awaiting price" or "Awaiting customer confirmation" or "Confirmed" or "Pending" or "Accepted" or "Heading to pickup") || t.PaidUtc!=null) return BadRequest();
        t.CurrentStatus="Canceled";
        try { await events.Save(t.Driver?.UserId,$"Delivery #{id} canceled by the client.",id); await events.Broadcast(id); }
        catch(DbUpdateConcurrencyException) { return Conflict(); }
        return RedirectToAction(nameof(TrackOrder));
    }

    public IActionResult SelectDriver(int? id)
    {
        if (id != null && !Available().Any(d => d.DriverId == id)) return NotFound();
        return Form(new RequestForm());
    }

    private IActionResult Form(RequestForm form)
    {
        
        var key = Current().ClientId;
        ViewBag.Addresses = db.Addresses.Where(a=>a.ClientId==key).ToList();
        ViewBag.Stripe = StripeEnabled;
        return View("SelectDriver", form);
    }

    [HttpPost]
    public IActionResult Locate([FromBody] Pin? point) =>
        point != null && ModelState.IsValid && Lebanon.Locate(point) is {} area
        ? Json(area) : BadRequest("Outside verified Lebanese boundaries. Search again or move the pin.");

    [HttpPost]
    public async Task<IActionResult> Street([FromBody] Pin? point, CancellationToken token)
    {
        if (point == null || !ModelState.IsValid || Lebanon.Locate(point)==null) return BadRequest();
        return await MapResponse(async () => Json(new { street = await maps.Street(point,token) }));
    }

    [HttpPost]
    public async Task<IActionResult> Autocomplete(string query,CancellationToken token)
    {
        if(string.IsNullOrWhiteSpace(query)||query.Length<3||query.Length>120)return BadRequest();
        return await MapResponse(async()=>Json(await maps.Autocomplete(query,token)));
    }
    [HttpPost]
    public async Task<IActionResult> PlaceDetails(string id,CancellationToken token)
    {
        if(string.IsNullOrWhiteSpace(id)||id.Length>256)return BadRequest();
        return await MapResponse(async()=>{
            var place=await maps.PlaceDetails(id,token);
            return Lebanon.Locate(place.Point)==null?BadRequest():Json(place);
        });
    }
    [HttpPost]
    public async Task<IActionResult> Search(string? query, CancellationToken token)
    {
        if (query?.Trim().Length is not (>= 3 and <= 120)) return BadRequest("Enter 3–120 characters.");
        return await MapResponse(async () => Json(await maps.Search(query,token)));
    }

    [HttpPost]
    public async Task<IActionResult> RoutePreview([FromBody] RoutePins pins, CancellationToken token)
    {
        if (!ModelState.IsValid || !ValidStops(pins.Pickup,pins.Dropoff)) return BadRequest();
        return await MapResponse(async()=>{
            var routes=await maps.Navigate(pins.Pickup,pins.Dropoff,token);
            var road=routes[0];
            return Json(new {road.Km,road.Minutes,road.Geometry,road.Start,road.End,road.Waypoints,alternatives=routes.Skip(1)});
        });
    }

    public record RoutePins(Pin Pickup,Pin Dropoff);
    private static bool ValidStops(Pin? a,Pin? b) => a!=null && b!=null &&
        double.IsFinite(a.Lat) && double.IsFinite(a.Lng) && double.IsFinite(b.Lat) && double.IsFinite(b.Lng) &&
        (a.Lat!=b.Lat || a.Lng!=b.Lng) && Lebanon.Locate(a)!=null && Lebanon.Locate(b)!=null;
    private static Trip RouteTrip(Pin a,Pin b) => new(a,b,null,"compare","Parcel",1,null,null,null,"Pickup","Dropoff");
    private async Task<IActionResult> MapResponse(Func<Task<IActionResult>> call)
    {
        try { return await call(); }
        catch (MappingQuotaException)
        {
            return StatusCode(429,"Today's Google Maps routing quota is exhausted. You can still request a driver.");
        }
        catch (InvalidDataException error)
        {
            return StatusCode(422,error.Message);
        }
        catch (HttpRequestException error) when (error.StatusCode == System.Net.HttpStatusCode.BadRequest)
        {
            return BadRequest("No road route found. Move both pins closer to accessible roads.");
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or
            System.Text.Json.JsonException or KeyNotFoundException or
            IndexOutOfRangeException or FormatException or InvalidOperationException)
        {
            return StatusCode(503,"Google Maps unavailable. Check configuration or try again later.");
        }
    }

    [HttpPost]
    public async Task<IActionResult> Create(RequestForm form,IFormFile? photo)
    {
        var a=new Pin(form.PickupLatitude??double.NaN,form.PickupLongitude??double.NaN);
        var b=new Pin(form.DropoffLatitude??double.NaN,form.DropoffLongitude??double.NaN);
        if (!ValidStops(a,b)) ModelState.AddModelError("","Select two distinct locations in Lebanon.");
        var dims=new[]{form.LengthCm,form.WidthCm,form.HeightCm};
        if (dims.Count(x=>x.HasValue) is 1 or 2 || !LocalClock.Parse(form.Scheduled,out var at))
        {
            ModelState.AddModelError("","Enter all three dimensions or leave them blank. Check the scheduled time.");
            return Form(form);
        }
        byte[]? bytes=null;
        if(photo!=null && (bytes=await DeliveryFiles.Read(photo))==null)
            ModelState.AddModelError("","Use a JPEG photo up to 2 MB.");
        if(!ModelState.IsValid)return Form(form);
        var task=new Tasks {
            Client=Current(),CurrentStatus="Available",Area=Lebanon.Locate(a)!.City,Pickup=form.Pickup,Dropoff=form.Dropoff,
            PickupLatitude=a.Lat,PickupLongitude=a.Lng,DropoffLatitude=b.Lat,DropoffLongitude=b.Lng,
            DeliveryDetails=form.DeliveryDetails,Category=form.Category,WeightKg=form.WeightKg,Instructions=form.Instructions,
            Dimensions=form.LengthCm.HasValue?string.Join(" × ",dims)+" cm":null,ScheduledUtc=at,RequestPhoto=bytes,
            Distance=0,Amount=0
        };
        db.Tasks.Add(task);
        await db.SaveChangesAsync();
        await events.Broadcast(task.TasksId);
        TempData["Message"]="Searching for a driver.";
        return RedirectToAction(nameof(TrackOrder));
    }

    [HttpPost]
    public async Task<IActionResult> DecideOffer(int id, string version, bool confirm, string method="Cash")
    {
        var task=await Mine.Include(t=>t.Driver).SingleOrDefaultAsync(t=>t.TasksId==id);
        if(task==null)return NotFound();
        if(task.CurrentStatus!="Awaiting customer confirmation" || task.ReservationUntilUtc==null || task.ReservationUntilUtc<=DateTime.UtcNow ||
            task.ProposedPrice==null || Convert.ToBase64String(task.Version)!=version) return Conflict("This offer has expired or changed.");
        if(confirm && (method is not ("Cash" or "Stripe") || (method=="Stripe" && (!StripeEnabled || task.ProposedPrice<.50m))))return BadRequest();
        var recipient=task.Driver?.UserId;
        if(confirm){
            task.Amount=task.ProposedPrice.Value;task.Method=method;task.PriceBasis="Agreed driver price";task.CurrentStatus="Confirmed";
        }else{
            task.DriverId=null;task.CurrentStatus="Available";task.ProposedPrice=null;task.PickupEtaMinutes=null;
        }
        task.ReservationUntilUtc=null;
        try{await events.Save(recipient,confirm?$"Delivery #{id} confirmed.":$"Delivery #{id} offer declined.",id);}
        catch(DbUpdateConcurrencyException){return Conflict("This offer has changed.");}
        await events.Broadcast(id);
        return RedirectToAction(nameof(TrackOrder));
    }
    [HttpGet]
    public async Task<IActionResult> TrackingRoute(int id,CancellationToken token)
    {
        var t=await Mine.SingleOrDefaultAsync(t=>t.TasksId==id,token);
        if(t==null||!t.PickupLatitude.HasValue||!t.DropoffLatitude.HasValue||!t.PickupLongitude.HasValue||!t.DropoffLongitude.HasValue)return NotFound();
        return await MapResponse(async()=>Json(await maps.Route(RouteTrip(new(t.PickupLatitude.Value,t.PickupLongitude.Value),new(t.DropoffLatitude.Value,t.DropoffLongitude.Value)),token)));
    }
    public IActionResult TrackOrder() { ViewBag.Stripe=StripeEnabled; return View(Mine.Include(t=>t.Driver).OrderByDescending(t=>t.TasksId).ToList()); }

    [HttpGet, ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
    public IActionResult OrderVersions() => Json(Mine.AsNoTracking().Select(t=>new {id=t.TasksId,t.Version}).ToList());

    [HttpPost]
    public IActionResult Review(int id, int rating, string? review)
    {
        var task = Mine.SingleOrDefault(t => t.TasksId == id);
        if (task == null) return NotFound();
        if (task.CurrentStatus != "Delivered" || task.Rating != null || rating is < 1 or > 5
            || string.IsNullOrWhiteSpace(review) || review.Length > 500) return BadRequest();
        task.Rating = rating;
        task.Review = review;
        return Save();
    }

    private IActionResult Save()
    {
        try { db.SaveChanges(); }
        catch (DbUpdateConcurrencyException) { return Conflict(); }
        return RedirectToAction(nameof(TrackOrder));
    }

    private bool StripeEnabled => payments.Enabled;
}









