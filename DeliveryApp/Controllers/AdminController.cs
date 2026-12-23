using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;
using DeliveryApp.Models;

namespace DeliveryApp.Controllers;

[Authorize(Roles = "Administrator")]
public class AdminController(ApplicationDbContext db, DeliveryApp.Services.MapService maps) : Controller
{
    public IActionResult Dashboards()
    {
        ViewBag.Clients = db.Clients.Count();
        ViewBag.Users = db.Users.Count();
        ViewBag.Tickets = db.Tickets.Count(t=>t.Reply==null);
        ViewBag.Drivers = db.Drivers.OrderByDescending(d => d.DriverId).ToList();
        ViewBag.DispatchSettings=db.DispatchSettings.SingleOrDefault()??new DispatchSettings();
        ViewBag.MapConfigured=maps.Configured;ViewBag.MapRequests=maps.Requests;ViewBag.MapErrors=maps.Errors;
        ViewBag.Audits=db.DeliveryAudits.OrderByDescending(a=>a.Id).Take(30).ToList();
        return View(db.Tasks.Include(t => t.Client).Include(t => t.Driver).OrderByDescending(t => t.TasksId).ToList());
    }

    [HttpPost]
    public IActionResult ConfigureDispatch(int reminderSeconds,int reservationMinutes,double nearbyRadiusKm)
    {
        if(reminderSeconds is <15 or >3600 || reservationMinutes is <1 or >60 || !double.IsFinite(nearbyRadiusKm) || nearbyRadiusKm is <.2 or >20)return BadRequest();
        var settings=db.DispatchSettings.SingleOrDefault();
        if(settings==null){settings=new DispatchSettings();db.DispatchSettings.Add(settings);}
        settings.ReminderSeconds=reminderSeconds;settings.ReservationMinutes=reservationMinutes;settings.NearbyRadiusKm=nearbyRadiusKm;db.SaveChanges();
        return RedirectToAction(nameof(Dashboards));
    }
    public IActionResult Drivers() => View(db.Drivers.OrderByDescending(d => d.DriverId).ToList());

    public IActionResult Clients()
    {
        ViewBag.Locked = db.Users.Where(u => u.LockoutEnd > DateTimeOffset.UtcNow).Select(u => u.Id).ToHashSet();
        return View(db.Clients.OrderByDescending(c => c.ClientId).ToList());
    }

    [HttpPost]
    public IActionResult Access(int id, bool block)
    {
        var client = db.Clients.Find(id);
        if (client == null) return NotFound();
        var user = db.Users.Single(u => u.Id == client.UserId);
        user.LockoutEnabled = true;
        user.LockoutEnd = block ? DateTimeOffset.UtcNow.AddYears(100) : null;
        user.AccessFailedCount = 0;
        db.SaveChanges();
        TempData["Message"] = block ? "Client access blocked." : "Client access restored.";
        return RedirectToAction(nameof(Clients));
    }

    public IActionResult Deliveries() => View(db.Tasks.Include(t => t.Driver).Include(t => t.Client)
        .OrderByDescending(t => t.TasksId).ToList());

    [HttpPost]
    public IActionResult Manage(int id, string state, bool directory = false)
    {
        var driver = db.Drivers.Find(id);
        if (driver == null) return NotFound();
        if (state is not ("Approved" or "Suspended" or "Blocked")) return BadRequest();
        if (state == "Approved" && (driver.Plate == "")) return BadRequest();
        driver.State = state;
        db.SaveChanges();
        TempData["Message"] = $"{driver.Name} · {state}";
        return RedirectToAction(directory ? nameof(Drivers) : nameof(Dashboards));
    }

    public IActionResult Report(DateTime? startDate, DateTime? endDate, bool export=false)
    {
        if (!ModelState.IsValid || startDate > endDate || endDate == DateTime.MaxValue.Date)
        {
            ModelState.AddModelError("", "Choose a valid date range.");
            return View(new List<Tasks>());
        }
        var query = db.Tasks.Include(t => t.Driver).Include(t => t.Client).AsQueryable();
        if (startDate.HasValue) query = query.Where(t => t.CreatedUtc >= startDate.Value);
        if (endDate.HasValue) query = query.Where(t => t.CreatedUtc < endDate.Value.AddDays(1));
        if(export)
        {
            var csv = new System.Text.StringBuilder("Order,CreatedUTC,ClientID,DriverID,Status,Payment,FeeUSD,PaidUSD\\r\\n".Replace("\\r\\n",Environment.NewLine));
            foreach(var t in query.OrderBy(t=>t.TasksId))
                csv.AppendLine(FormattableString.Invariant($"{t.TasksId},{t.CreatedUtc:O},{t.ClientId},{t.DriverId},{t.CurrentStatus},{t.Method},{t.Amount},{(t.PaidUtc!=null?t.Amount:0)}"));
            return File(System.Text.Encoding.UTF8.GetBytes(csv.ToString()),"text/csv","deliveries.csv");
        }
        return View(query.ToList());
    }
}

