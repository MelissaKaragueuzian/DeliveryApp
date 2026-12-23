using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.DataProtection;
using System.Security.Cryptography;
using DeliveryApp.Models;
using DeliveryApp.Data;

namespace DeliveryApp.Services;

[Authorize]
public class DeliveryHub(ApplicationDbContext db) : Hub
{
    public override async Task OnConnectedAsync()
    {
        if(Context.User?.IsInRole("Driver")==true) await Groups.AddToGroupAsync(Context.ConnectionId,"drivers");
        if(Context.User?.IsInRole("Administrator")==true)await Groups.AddToGroupAsync(Context.ConnectionId,"administrators");
        await base.OnConnectedAsync();
    }

    [Authorize(Roles="Driver")]
    public async Task Location(Pin point)
    {
        if(!double.IsFinite(point.Lat)||!double.IsFinite(point.Lng)||Lebanon.Locate(point)==null) return;
        var driver=await db.Drivers.SingleOrDefaultAsync(d=>d.UserId==Context.UserIdentifier && d.State=="Approved" && d.Available);
        if(driver==null) return;
        var updated=await db.Drivers.Where(d=>d.DriverId==driver.DriverId && d.State=="Approved" && d.Available).ExecuteUpdateAsync(set=>set.SetProperty(d=>d.LastLatitude,point.Lat).SetProperty(d=>d.LastLongitude,point.Lng).SetProperty(d=>d.LocationUtc,DateTime.UtcNow));
        if(updated==0)return;
        var orders=await db.Tasks.Where(t=>t.DriverId==driver.DriverId && (t.CurrentStatus=="Confirmed" || t.CurrentStatus=="Accepted" || t.CurrentStatus=="Heading to pickup" || t.CurrentStatus=="Arrived at pickup" || t.CurrentStatus=="Picked up" || t.CurrentStatus=="Out for delivery" || t.CurrentStatus=="Arrived at destination" || t.CurrentStatus=="In Progress"))
            .Select(t=>new {t.TasksId,t.Client.UserId}).ToListAsync();
        foreach(var order in orders)
            if(order.UserId!=null) await Clients.User(order.UserId).SendAsync("DriverLocation",order.TasksId,point);
        await Clients.User(Context.UserIdentifier!).SendAsync("CurrentLocation",point);
    }
}

public class DispatchReminder(IServiceScopeFactory scopes,IHubContext<DeliveryHub> hub,IConfiguration config) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var lastReminder=DateTime.MinValue;
        using var timer=new PeriodicTimer(TimeSpan.FromSeconds(5));
        while(await timer.WaitForNextTickAsync(stoppingToken))
        {
            using var scope=scopes.CreateScope();
            var db=scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            try
            {
                                var now=DateTime.UtcNow;
                var expired=await db.Tasks.Where(t=>(t.CurrentStatus=="Awaiting price" || t.CurrentStatus=="Awaiting customer confirmation") && t.ReservationUntilUtc<=now)
                    .Select(t=>new {t.TasksId,t.Client.UserId}).ToListAsync(stoppingToken);
                foreach(var entry in expired)
                {
                    var changed=await db.Tasks.Where(t=>t.TasksId==entry.TasksId && (t.CurrentStatus=="Awaiting price" || t.CurrentStatus=="Awaiting customer confirmation") && t.ReservationUntilUtc<=now)
                        .ExecuteUpdateAsync(set=>set.SetProperty(t=>t.DriverId,(int?)null).SetProperty(t=>t.CurrentStatus,"Available")
                        .SetProperty(t=>t.ReservationUntilUtc,(DateTime?)null).SetProperty(t=>t.ProposedPrice,(decimal?)null).SetProperty(t=>t.PickupEtaMinutes,(int?)null),stoppingToken);
                    if(changed>0){if(entry.UserId!=null)await hub.Clients.User(entry.UserId).SendAsync("Changed",entry.TasksId,stoppingToken);await hub.Clients.Group("drivers").SendAsync("Changed",entry.TasksId,stoppingToken);await hub.Clients.Group("administrators").SendAsync("Changed",entry.TasksId,stoppingToken);}
                }
                var interval=await db.DispatchSettings.Select(x=>x.ReminderSeconds).FirstOrDefaultAsync(stoppingToken);
                if(now-lastReminder>=TimeSpan.FromSeconds(interval>0?interval:Math.Clamp(config.GetValue("Dispatch:ReminderSeconds",60),15,3600)) && await db.Tasks.AnyAsync(t=>t.CurrentStatus=="Available",stoppingToken))
                    { lastReminder=now; await hub.Clients.Group("drivers").SendAsync("Changed",0,stoppingToken); }
            }
            catch(Exception e) when(e is not OperationCanceledException) { scope.ServiceProvider.GetRequiredService<ILogger<DispatchReminder>>().LogWarning("Dispatch reminder deferred."); }
        }
    }
}
public class DeliveryEvents(ApplicationDbContext db, IHubContext<DeliveryHub> hub,
    IDataProtectionProvider protection, ILogger<DeliveryEvents> logger)
{
    private readonly IDataProtector pins = protection.CreateProtector("Delivery.Handoff.v1");

    public void Issue(Tasks order)
    {
        var code = RandomNumberGenerator.GetInt32(100000,1000000).ToString();
        order.ProtectedPin = pins.Protect($"{order.TasksId}:{code}");
        order.PinFailures = 0;
        order.RetryUtc = null;
    }

    public string? Code(Tasks order)
    {
        if (order.ProtectedPin == null || order.CurrentStatus is not ("In Progress" or "Out for delivery" or "Arrived at destination")) return null;
        try
        {
            var pieces = pins.Unprotect(order.ProtectedPin).Split(':');
            return pieces[0] == order.TasksId.ToString() ? pieces[1] : null;
        }
        catch (CryptographicException) { return null; }
    }

    public async Task Broadcast(int id) { await hub.Clients.Group("drivers").SendAsync("Changed",id); await hub.Clients.Group("administrators").SendAsync("Changed",id); }
    public async Task Save(string? recipient, string message, int? orderId = null)
    {
        if (recipient != null)
            db.Notices.Add(new Notice { Owner=recipient, Body=message, OrderId=orderId });
        await db.SaveChangesAsync();
        if (recipient == null) return;
        try { await hub.Clients.User(recipient).SendAsync("Changed",orderId); }
        catch (Exception error) { logger.LogWarning(error,"Realtime notification deferred to inbox"); }
    }
}

public static class LocalClock
{
    private static readonly TimeZoneInfo Beirut = TimeZoneInfo.FindSystemTimeZoneById("Asia/Beirut");
    public static DateTime Local(DateTime utc) =>
        TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc,DateTimeKind.Utc), Beirut);

    public static bool Parse(string? value, out DateTime? utc)
    {
        utc = null;
        if (string.IsNullOrWhiteSpace(value)) return true;
        if (!DateTime.TryParseExact(value,"yyyy-MM-ddTHH:mm",System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.None,out var local) ||
            Beirut.IsInvalidTime(local) || Beirut.IsAmbiguousTime(local)) return false;
        utc = TimeZoneInfo.ConvertTimeToUtc(local,Beirut);
        return utc > DateTime.UtcNow && utc < DateTime.UtcNow.AddDays(31);
    }
}





