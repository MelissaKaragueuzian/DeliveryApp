using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using DeliveryApp.Data;
using DeliveryApp.Models;
using DeliveryApp.Services;

namespace DeliveryApp.Controllers;

[Authorize]
[ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
public class DeskController(ApplicationDbContext db, DeliveryEvents events, MapService maps) : Controller
{
    private string Me => User.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private bool Admin => User.IsInRole("Administrator");

    [HttpGet]
    public IActionResult RequestPhoto(int id)
    {
        var task=db.Tasks.AsNoTracking().SingleOrDefault(t=>t.TasksId==id &&
            (t.Client.UserId==Me || Admin || (User.IsInRole("Driver") &&
                ((t.Driver!=null && t.Driver.UserId==Me && t.Driver.State=="Approved") ||
                  (t.CurrentStatus=="Available" && db.Drivers.Any(d=>d.UserId==Me && d.State=="Approved" && d.Available))))));
        if(task?.RequestPhoto==null)return NotFound();
        Response.Headers.CacheControl="no-store";
        return File(task.RequestPhoto,"image/jpeg");
    }
    private Tasks? Order(int id) => db.Tasks.Include(t=>t.Client).Include(t=>t.Driver)
        .SingleOrDefault(t=>t.TasksId==id && (t.Client.UserId==Me ||
            (t.Driver!=null && t.Driver.UserId==Me && t.Driver.State=="Approved")));

    [HttpGet]
    public async Task<IActionResult> TrackingRoute(int id,CancellationToken token)
    {
        var t=Admin?db.Tasks.Find(id):Order(id);
        if(t?.PickupLatitude==null||t.PickupLongitude==null||t.DropoffLatitude==null||t.DropoffLongitude==null)return NotFound();
        try{
            var routes=await maps.Navigate(new(t.PickupLatitude.Value,t.PickupLongitude.Value),new(t.DropoffLatitude.Value,t.DropoffLongitude.Value),token);
            var road=routes[0];
            return Json(new {road.Km,road.Minutes,road.Geometry,road.Start,road.End,road.Waypoints,alternatives=routes.Skip(1)});
        }
        catch(MappingQuotaException){return StatusCode(429,"Today's Google Maps quota is exhausted.");}
        catch(Exception e) when(e is HttpRequestException or InvalidDataException or OperationCanceledException or System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException){return StatusCode(503);}
    }

    public IActionResult Inbox() => View(db.Notices.Where(x=>x.Owner==Me).OrderByDescending(x=>x.Id).ToList());

    public IActionResult Unread() => Json(db.Notices.Count(x=>x.Owner==Me && !x.Seen));

    [HttpPost]
    public IActionResult Read(int id)
    {
        db.Notices.Where(x=>x.Owner==Me && (id==0 || x.Id==id)).ExecuteUpdate(s=>s.SetProperty(x=>x.Seen,true));
        return RedirectToAction(nameof(Inbox));
    }

    public IActionResult Conversation(int id)
    {
        var t=Order(id);
        if(t==null) return NotFound();
        ViewBag.Order=t;
        return View(db.Messages.Where(m=>m.TasksId==id).OrderBy(m=>m.Id).ToList());
    }

    [HttpPost]
    public async Task<IActionResult> Send(int id, string? body)
    {
        var t=Order(id);
        if(t==null) return NotFound();
        if(!t.NextSteps().Any() || string.IsNullOrWhiteSpace(body) || body.Length>500) return BadRequest();
        db.Messages.Add(new ChatLine{TasksId=id,Author=Me,Body=body.Trim()});
        await events.Save(t.Client.UserId==Me?t.Driver?.UserId:t.Client.UserId,$"New message on delivery #{id}",id);
        return RedirectToAction(nameof(Conversation),new{id});
    }

    public IActionResult Support() => View(db.Tickets.Where(t=>Admin || t.Owner==Me).OrderByDescending(t=>t.Id).ToList());

    [HttpPost,Authorize(Roles="Client,Driver")]
    public IActionResult Open(string? subject,string? body)
    {
        if(string.IsNullOrWhiteSpace(body) || body.Length>1000 || string.IsNullOrWhiteSpace(subject) || subject.Length>100)
            return BadRequest();
        db.Tickets.Add(new Ticket{Subject=subject,Body=body,Owner=Me});
        db.SaveChanges();
        TempData["Message"]="Your request was sent to support.";
        return RedirectToAction(nameof(Support));
    }

    [HttpPost,Authorize(Roles="Administrator")]
    public async Task<IActionResult> Resolve(int id,string? reply)
    {
        var ticket=db.Tickets.Find(id);
        if(ticket==null) return NotFound();
        if(ticket.Reply!=null || string.IsNullOrWhiteSpace(reply) || reply.Length>1000) return BadRequest();
        ticket.Reply=reply;
        await events.Save(ticket.Owner,$"Support replied to ticket #{id}.");
        return RedirectToAction(nameof(Support));
    }

    [Authorize(Roles="Administrator")]
    public IActionResult Promotions() => View(db.Promotions.OrderBy(p=>p.Code).ToList());

    [HttpPost,Authorize(Roles="Administrator")]
    public IActionResult Promote(string? code,int percent)
    {
        if(code==null || !System.Text.RegularExpressions.Regex.IsMatch(code,@"\A[A-Za-z0-9]{3,20}\z") ||
            percent is <1 or >80) return BadRequest();
        code=code.ToUpperInvariant();
        if(db.Promotions.Find(code)==null)
        {
            db.Promotions.Add(new Promotion{Code=code,Percent=percent});
            db.SaveChanges();
        }
        else TempData["Message"]="That code already exists.";
        return RedirectToAction(nameof(Promotions));
    }

    [HttpPost,Authorize(Roles="Administrator")]
    public IActionResult Toggle(string code)
    {
        var promo=db.Promotions.Find(code);
        if(promo==null) return NotFound();
        promo.Active=!promo.Active;
        db.SaveChanges();
        return RedirectToAction(nameof(Promotions));
    }

    [Authorize(Roles="Driver,Administrator")]
    public IActionResult Documents()
    {
        var docs=from u in db.Uploads join d in db.Drivers on u.DriverId equals d.DriverId
                 where u.OrderId==null && (Admin || d.UserId==Me)
                 select new DocumentRow(u.Id,d.Name,u.Created);
        return View(docs.ToList());
    }

    [HttpPost,Authorize(Roles="Driver"),RequestSizeLimit(2200000)]
    public async Task<IActionResult> Document(IFormFile? photo)
    {
        if(photo==null || await DeliveryFiles.Read(photo) is not byte[] bytes) return BadRequest("Choose a JPEG up to 2 MB.");
        var driver=db.Drivers.Single(d=>d.UserId==Me);
        var old=db.Uploads.FirstOrDefault(x=>x.DriverId==driver.DriverId && x.OrderId==null);
        if(old!=null) db.Remove(old);
        db.Uploads.Add(new Upload{DriverId=driver.DriverId,Bytes=bytes});
        db.SaveChanges();
        TempData["Message"]="Document saved.";
        return RedirectToAction(nameof(Documents));
    }

    public IActionResult Download(int id,bool proof=false)
    {
        Upload? item;
        if(proof)
        {
            if(Order(id)==null) return NotFound();
            item=db.Uploads.FirstOrDefault(x=>x.OrderId==id);
        }
        else item=db.Uploads.SingleOrDefault(x=>x.Id==id && x.OrderId==null &&
            (Admin || db.Drivers.Any(d=>d.DriverId==x.DriverId && d.UserId==Me)));
        if(item==null) return NotFound();
        Response.Headers["X-Content-Type-Options"]="nosniff";
        return File(item.Bytes,"application/octet-stream",proof?"delivery.jpg":"vehicle.jpg");
    }

    [Authorize(Roles="Client")]
    public IActionResult Receipt(int id)
    {
        var order=Order(id);
        if(order?.PaidUtc==null || order.CurrentStatus!="Delivered") return NotFound();
        return File(DeliveryFiles.Receipt(order),"application/pdf",$"receipt-{id}.pdf");
    }
}

public record DocumentRow(int Id,string Driver,DateTime Created);



