using DeliveryApp.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;
using DeliveryApp.Models;

namespace DeliveryApp.Controllers;

[Authorize(Roles = "Driver")]
public class DriverController(ApplicationDbContext db, UserManager<IdentityUser> users, DeliveryEvents events, MapService maps, IConfiguration config) : Controller
{
    public IActionResult Dashboard()
    {
        var driver = Current();
        if (driver.State == "Blocked") return Forbid();
        ViewBag.Driver = driver;
        return View(db.Tasks.Include(t => t.Client).Where(t => t.DriverId == driver.DriverId)
            .OrderByDescending(t => t.TasksId).ToList());
    }

    [AllowAnonymous]
    public IActionResult Register() => View();

    private Driver Current() => db.Drivers.Include(d => d.Pricing).Single(d => d.UserId == users.GetUserId(User));

    public IActionResult ProfileSetup()
    {
        var d = Current();
        if (d.State == "Blocked") return Forbid();
        ViewBag.State = d.State;
        var hours = d.AvailabilityHours.Split('-');
        return View(new Profile { Name = d.Name, ContactInformation = d.ContactInformation,
            Plate = d.Plate, LicenseDetails = d.LicenseDetails, VehicleType = d.VehicleType,
            PricingModel = d.PricingModel, Rate = (decimal)d.Pricing.Rate, Available = d.Available,
            Start = int.Parse(hours[0]), End = int.Parse(hours[1]), Areas = d.Areas });
    }

    [HttpPost]
    public IActionResult ProfileSetup(Profile form)
    {
        var d = Current();
        if (d.State == "Blocked") return Forbid();
        ViewBag.State = d.State;
        if (!ModelState.IsValid) return View(form);
        if (d.State == "Approved" && (d.Plate != form.Plate || d.LicenseDetails != form.LicenseDetails
            || d.VehicleType != form.VehicleType || d.Name != form.Name)) d.State = "Pending";
        d.Name = form.Name;
        d.ContactInformation = form.ContactInformation;
        d.Plate = form.Plate;
        d.VehicleType = form.VehicleType;
        d.LicenseDetails = form.LicenseDetails;
        d.PricingModel = d.Pricing.PricingModel = form.PricingModel;
        d.Pricing.Rate = (double)form.Rate;
        d.Areas = "All Lebanon";
        d.AvailabilityHours = $"{form.Start}-{form.End}";
        d.Available = form.Available;
        db.SaveChanges();
        TempData["Message"] = "Driver profile saved.";
        return RedirectToAction(nameof(ProfileSetup));
    }

    [HttpPost]
    public IActionResult Availability(bool online)
    {
        var driver = Current();
        if(driver.State!="Approved") return Forbid();
        driver.Available=online; if(!online){driver.LastLatitude=null;driver.LastLongitude=null;driver.LocationUtc=null;}
        db.SaveChanges();
        return RedirectToAction(nameof(Dashboard));
    }

    public IActionResult TaskManagement()
    {
        var d = Current();
        if (d.State != "Approved") return Forbid();
        ViewBag.Online=d.Available;
        return View(db.Tasks.Include(t => t.Client).Where(t => t.DriverId == d.DriverId)
            .OrderByDescending(t => t.TasksId).ToList());
    }

    private async Task<int> ReservationMinutes()
    {
        var configured=await db.DispatchSettings.Select(x=>x.ReservationMinutes).FirstOrDefaultAsync();
        return configured>0?configured:Math.Clamp(config.GetValue("Dispatch:ReservationMinutes",5),1,60);
    }

    private static string[] ActiveStates => ["Confirmed","Accepted","Heading to pickup","Arrived at pickup","Picked up","Out for delivery","Arrived at destination","In Progress"];
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string,DateTime> NearbyNotified = new();
    private static bool Collected(Tasks t)=>t.CurrentStatus is "Picked up" or "Out for delivery" or "Arrived at destination" or "In Progress";
    private static double Capacity(Driver d)=>d.VehicleType.Contains("scooter",StringComparison.OrdinalIgnoreCase)||d.VehicleType.Contains("bike",StringComparison.OrdinalIgnoreCase)?10:d.VehicleType.Contains("van",StringComparison.OrdinalIgnoreCase)?100:30;
    private static bool Valid(Pin p)=>double.IsFinite(p.Lat)&&double.IsFinite(p.Lng)&&Lebanon.Locate(p)!=null;
    private static double Distance(Pin a,Pin b)
    {
        var lat=(b.Lat-a.Lat)*Math.PI/180;var lng=(b.Lng-a.Lng)*Math.PI/180;
        var x=Math.Sin(lat/2)*Math.Sin(lat/2)+Math.Cos(a.Lat*Math.PI/180)*Math.Cos(b.Lat*Math.PI/180)*Math.Sin(lng/2)*Math.Sin(lng/2);
        return 6371*2*Math.Asin(Math.Sqrt(Math.Clamp(x,0,1)));
    }
    private static Pin Pickup(Tasks t)=>new(t.PickupLatitude??double.NaN,t.PickupLongitude??double.NaN);
    private static Pin Dropoff(Tasks t)=>new(t.DropoffLatitude??double.NaN,t.DropoffLongitude??double.NaN);

    [HttpPost]
    public async Task<IActionResult> Optimize([FromBody] Pin origin,CancellationToken token)
    {
        var driver=Current();if(driver.State!="Approved"||!Valid(origin))return BadRequest();
        var active=await db.Tasks.AsNoTracking().Where(t=>t.DriverId==driver.DriverId && ActiveStates.Contains(t.CurrentStatus)).ToListAsync(token);
        var shipments=active.Where(t=>Valid(Pickup(t))&&Valid(Dropoff(t))&&(Collected(t)||t.ScheduledUtc==null||t.ScheduledUtc<=DateTime.UtcNow.AddDays(1))).Select(t=>new RouteShipment(t.TasksId,Pickup(t),Dropoff(t),Collected(t),t.ScheduledUtc,t.WeightKg??1)).ToList();
        if(shipments.Count==0)return Json(new {stops=Array.Empty<object>()});
        try{return Json(await maps.Optimize(origin,shipments,Capacity(driver),token));}
        catch(Exception e) when(e is HttpRequestException or OperationCanceledException or InvalidDataException or System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException or IOException or System.Security.Cryptography.CryptographicException){return StatusCode(503,"Route optimization unavailable. Check Google Maps configuration.");}
    }

    [HttpPost]
    public async Task<IActionResult> Nearby([FromBody] Pin origin,CancellationToken token)
    {
        var driver=Current();if(driver.State!="Approved"||!driver.Available||!Valid(origin))return BadRequest();
        var radius=await db.DispatchSettings.Select(x=>x.NearbyRadiusKm).FirstOrDefaultAsync(token);if(radius<=0)radius=2;
        var active=await db.Tasks.AsNoTracking().Where(t=>t.DriverId==driver.DriverId&&ActiveStates.Contains(t.CurrentStatus)).ToListAsync(token);
        var next=active.Select(t=>Collected(t)?Dropoff(t):Pickup(t)).Where(Valid).OrderBy(p=>Distance(origin,p)).FirstOrDefault();
        var available=await db.Tasks.AsNoTracking().Where(t=>t.CurrentStatus=="Available"&&t.DriverId==null).ToListAsync(token);
        var now=DateTime.UtcNow;
        foreach(var entry in NearbyNotified.Where(x=>now-x.Value>TimeSpan.FromHours(12))) NearbyNotified.TryRemove(entry.Key,out _);
        var candidates=available.Where(t=>Valid(Pickup(t))&&Valid(Dropoff(t))&&
            (Distance(origin,Pickup(t))<=radius || (next!=null && Distance(origin,Pickup(t))+Distance(Pickup(t),next)-Distance(origin,next)<=radius)))
            .OrderBy(t=>Distance(origin,Pickup(t))).Take(3);
        var result=new List<object>();
        foreach(var t in candidates)
        {
            if(!NearbyNotified.TryAdd($"{driver.DriverId}:{t.TasksId}:{Convert.ToBase64String(t.Version)}",now))continue;
            Road? pickupRoad=null;int? detour=null;
            try{
                pickupRoad=await maps.Compute([origin,Pickup(t)],token);
                if(next!=null){var baseline=await maps.Compute([origin,next],token);var added=await maps.Compute([origin,Pickup(t),Dropoff(t),next],token);detour=Math.Max(0,added.Minutes-baseline.Minutes);}
            }catch(Exception e) when(e is HttpRequestException or OperationCanceledException or InvalidDataException or KeyNotFoundException or InvalidOperationException or System.Text.Json.JsonException){}
            result.Add(new{id=t.TasksId,t.Pickup,t.Dropoff,t.DeliveryDetails,pickupKm=pickupRoad?.Km,pickupMinutes=pickupRoad?.Minutes,additionalMinutes=detour,directKm=Math.Round(Distance(origin,Pickup(t)),2),alongRoute=next!=null&&Distance(origin,Pickup(t))+Distance(Pickup(t),next)-Distance(origin,next)<=radius});
        }
        return Json(result);
    }
    [HttpGet]
    public IActionResult Dispatch()
    {
        var driver = Current();
        if (driver.State != "Approved") return Forbid();
        var load=db.Tasks.Where(t=>t.DriverId==driver.DriverId && t.CurrentStatus!="Delivered" && t.CurrentStatus!="Canceled").Sum(t=>t.WeightKg??1);
        var remaining=Capacity(driver)-load;
        return Json(db.Tasks.AsNoTracking()
            .Where(t => (driver.Available && t.CurrentStatus == "Available" && t.DriverId == null && (t.WeightKg??1)<=remaining) ||
                (t.DriverId == driver.DriverId && t.CurrentStatus != "Delivered" && t.CurrentStatus != "Canceled"))
            .Select(t => new { id=t.TasksId, t.Pickup,t.Dropoff,t.PickupLatitude,t.PickupLongitude,
                t.DropoffLatitude,t.DropoffLongitude,t.CurrentStatus,t.Amount,t.Distance,t.DrivingMinutes,
                t.Category,t.WeightKg,t.ScheduledUtc,t.Method,t.DeliveryDetails,t.RouteJson,t.ProposedPrice,t.PickupEtaMinutes,t.ReservationUntilUtc, hasPhoto=t.RequestPhoto!=null }));
    }

    [HttpPost]
    public async Task<IActionResult> DispatchRoute([FromBody] List<Pin> points,CancellationToken token)
    {
        if (Current().State!="Approved") return Forbid();
        if (points.Count<2 || points.Count>50 || points.Any(p=>Lebanon.Locate(p)==null)) return BadRequest();
        try { return Json((await maps.DispatchRoute(points,token))[0]); }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or InvalidOperationException or System.Text.Json.JsonException or KeyNotFoundException) { return StatusCode(503); }
    }

    public record BookingRouteRequest(int Id,Pin? Origin);

    [HttpPost]
    public async Task<IActionResult> BookingRoute([FromBody] BookingRouteRequest request,CancellationToken token)
    {
        var driver=Current();
        if(driver.State!="Approved")return Forbid();
        var load=await db.Tasks.Where(t=>t.DriverId==driver.DriverId && t.CurrentStatus!="Delivered" && t.CurrentStatus!="Canceled").SumAsync(t=>t.WeightKg??1,token);
        var remaining=Capacity(driver)-load;
        var order=await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t=>t.TasksId==request.Id &&
            ((t.DriverId==driver.DriverId && t.CurrentStatus!="Delivered" && t.CurrentStatus!="Canceled") ||
             (driver.Available && t.DriverId==null && t.CurrentStatus=="Available" && (t.WeightKg??1)<=remaining)),token);
        if(order==null)return NotFound();
        var pickup=Pickup(order);var dropoff=Dropoff(order);
        if(!Valid(pickup)||!Valid(dropoff)|| (request.Origin!=null&&!Valid(request.Origin)))return BadRequest("Select valid locations in Lebanon.");
        var stage=request.Origin==null?"Preview":Collected(order)?"To destination":"To pickup";
        var origin=request.Origin??pickup;
        var target=stage=="To pickup"?pickup:dropoff;
        if(Distance(origin,target)<0.015)return Json(new {orderId=order.TasksId,pickup,dropoff,stage,arrived=true,points=new[]{origin,target}});
        try{
            var routes=await maps.Navigate(origin,target,token);
            return Json(new {orderId=order.TasksId,pickup,dropoff,points=new[]{origin,target},stage,arrived=false,road=routes[0],alternatives=routes.Skip(1)});
        }
        catch(MappingQuotaException){return StatusCode(429,"Today's Google Maps quota is exhausted. Try again later.");}
        catch(Exception e) when(e is HttpRequestException or OperationCanceledException or InvalidDataException or InvalidOperationException or System.Text.Json.JsonException or KeyNotFoundException or IndexOutOfRangeException or FormatException)
        {return StatusCode(503,"Driving route unavailable. Check the selected locations and try again.");}
    }

    [HttpPost]
    public async Task<IActionResult> AcceptRequest(int id)
    {
        var driver = Current();
        if (driver.State != "Approved" || !driver.Available) return Forbid();
        var until=DateTime.UtcNow.AddMinutes(await ReservationMinutes());
        await using var transaction=await db.Database.BeginTransactionAsync();
        var online=await db.Drivers.Where(d=>d.DriverId==driver.DriverId && d.State=="Approved" && d.Available).ExecuteUpdateAsync(set=>set.SetProperty(d=>d.Available,true));
        if(online==0)return Forbid();
        var candidate=await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t=>t.TasksId==id && t.CurrentStatus=="Available");
        if(candidate==null)return Conflict();
        var load=await db.Tasks.Where(t=>t.DriverId==driver.DriverId && t.CurrentStatus!="Delivered" && t.CurrentStatus!="Canceled").SumAsync(t=>t.WeightKg??1);
        if(load+(candidate.WeightKg??1)>Capacity(driver))return Conflict("Vehicle capacity is currently full.");
        var changed = await db.Tasks.Where(t => t.TasksId == id && t.DriverId == null && t.CurrentStatus == "Available")
            .ExecuteUpdateAsync(set => set.SetProperty(t=>t.DriverId,driver.DriverId).SetProperty(t=>t.CurrentStatus,"Awaiting price").SetProperty(t=>t.ReservationUntilUtc,until));
        if (changed == 0) return Conflict("Another driver has already accepted or the request was canceled.");
        var task = await db.Tasks.Include(t=>t.Client).SingleAsync(t=>t.TasksId==id);
        await transaction.CommitAsync();
        await events.Save(task.Client.UserId,$"Driver found for delivery #{id}. Awaiting price.",id);
        await events.Broadcast(id);
        return Ok();
    }

    [HttpPost]
    public async Task<IActionResult> ProposePrice(int id,decimal price,int eta)
    {
        var driver=Current();
        if(driver.State!="Approved")return Forbid();
        if(price<.50m || price>10000 || price!=Math.Round(price,2) || eta<1 || eta>1440)return BadRequest("Enter a price of $0.50–$10,000 and pickup ETA of 1–1440 minutes.");
        var now=DateTime.UtcNow;
        var until=now.AddMinutes(await ReservationMinutes());
        var changed=await db.Tasks.Where(t=>t.TasksId==id && t.DriverId==driver.DriverId && t.CurrentStatus=="Awaiting price" && t.ReservationUntilUtc>now)
            .ExecuteUpdateAsync(set=>set.SetProperty(t=>t.ProposedPrice,price).SetProperty(t=>t.PickupEtaMinutes,eta)
                .SetProperty(t=>t.ReservationUntilUtc,until).SetProperty(t=>t.CurrentStatus,"Awaiting customer confirmation"));
        if(changed==0)return Conflict("Reservation expired.");
        var task=await db.Tasks.Include(t=>t.Client).SingleAsync(t=>t.TasksId==id);
        await events.Save(task.Client.UserId,$"Delivery #{id}: {driver.Name} proposed a price.",id);
        await events.Broadcast(id);
        return Ok();
    }
    [HttpPost]
    public async Task<IActionResult> UpdateTaskStatus(int id, string status, bool collected, string? pin, IFormFile? photo)
    {
        var task = db.Tasks.Include(t=>t.Client).SingleOrDefault(t => t.TasksId == id && t.Driver != null && t.Driver.UserId == users.GetUserId(User)
            && t.Driver.State == "Approved");
        if (task == null) return NotFound();
        if (!task.NextSteps().Contains(status)) return BadRequest();
        if (status is "In Progress" or "Heading to pickup" or "Out for delivery")
        {
            if(task.ScheduledUtc > DateTime.UtcNow.AddMinutes(30))
            {
                TempData["Message"]="Pickup opens 30 minutes before the scheduled time.";
                return RedirectToAction(nameof(TaskManagement));
            }
            if (status is "In Progress" or "Out for delivery") events.Issue(task);
        }
        if(status=="Delivered")
        {
            if(task.Method=="Cash" && !collected) return BadRequest();
            if(task.RetryUtc>DateTime.UtcNow) return StatusCode(429,"Wait five minutes before trying again.");
            if(events.Code(task) is not string expected || expected!=pin)
            {
                if(++task.PinFailures>=5)
                {
                    task.RetryUtc=DateTime.UtcNow.AddMinutes(5);
                    task.PinFailures=0;
                }
                try { db.SaveChanges(); } catch(DbUpdateConcurrencyException){return Conflict();}
                TempData["Message"]="Incorrect handoff PIN. Ask the client to check My deliveries.";
                return RedirectToAction(nameof(TaskManagement));
            }
            if(photo!=null)
            {
                var bytes=await DeliveryFiles.Read(photo);
                if(bytes==null) return BadRequest("Use a JPEG up to 2 MB.");
                db.Uploads.Add(new Upload{ DriverId=task.DriverId!.Value,OrderId=id,Bytes=bytes });
                task.HasProof=true;
            }
        }
        if(status is "Delivered" or "Canceled") task.ProtectedPin=null;
        if (status == "Delivered" && task.Method == "Cash")
        {
            if (!collected) return BadRequest();
            task.PaidUtc = DateTime.UtcNow;
        }
        task.CurrentStatus = status;
        try { await events.Save(task.Client.UserId,$"Delivery #{id} · {status}",id); await events.Broadcast(id); }
        catch (DbUpdateConcurrencyException) { return Conflict(); }
        TempData["Message"] = $"Delivery #{id} updated.";
        return RedirectToAction(nameof(TaskManagement));
    }
}







