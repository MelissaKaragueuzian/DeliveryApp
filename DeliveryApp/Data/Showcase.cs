using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Models;

namespace DeliveryApp.Data;

public static class Showcase
{
    // Explicit, local-only opt-in. Existing accounts and orders are never edited.
    public static async Task Add(ApplicationDbContext db,UserManager<IdentityUser> users)
    {
        var connection=db.Database.GetDbConnection();
        if(!connection.DataSource.StartsWith("(localdb)",StringComparison.OrdinalIgnoreCase) ||
           connection.Database is not ("DeliveryPortfolio2026" or "RouteFlowPortfolioPreview")) throw new InvalidOperationException("Local demo only.");
        if(await db.Drivers.AnyAsync(d=>d.Email=="showcase.cedar@example.test")) return;
        using var tx=await db.Database.BeginTransactionAsync();
        async Task<string> Account(string email,string role)
        {
            var u=new IdentityUser{Email=email,UserName=email};
            if(!(await users.CreateAsync(u)).Succeeded || !(await users.AddToRoleAsync(u,role)).Succeeded)
                throw new InvalidOperationException("Demo account name already in use.");
            return u.Id;
        }
        async Task<Driver> Courier(string code,string name,string vehicle,string areas,double rate,bool approved)
        {
            var email="showcase."+code+"@example.test";
            var d=new Driver{Email=email,Name=name,UserId=await Account(email,"Driver"),VehicleType=vehicle,
                Areas=areas,Plate="DEMO "+code.ToUpperInvariant(),LicenseDetails="Synthetic license",
                ContactInformation="Demo courier",PricingModel="fixed",Pricing=new Pricing{Rate=rate,PricingModel="fixed"},
                Available=true,AvailabilityHours="0-24",State=approved?"Approved":"Pending"};
            db.Drivers.Add(d);
            return d;
        }
        var cedar=await Courier("cedar","Lara · Demo","Scooter","Beirut, Achrafieh",6,true);
        var coast=await Courier("coast","Karim · Demo","Hatchback","Jounieh, Byblos",9,true);
        await Courier("peak","Nour · Demo","Cargo van","Zahle, Bekaa",12,false);
        const string email="showcase.parcel@example.test";
        var sample=new Client{UserId=await Account(email,"Client"),Name="Mira · Demo",Email=email,ContactInformation="Sample contact"};
        db.Clients.Add(sample);
        var client=await db.Clients.SingleOrDefaultAsync(c=>c.Email=="client@example.test") ?? sample;
        var driver=await db.Drivers.Include(d=>d.Pricing).SingleOrDefaultAsync(d=>d.Email=="driver@example.test" && d.State=="Approved") ?? cedar;
        void AddOrder(Client who,Driver courier,string area,string origin,string destination,string state,int age,string category,string? review=null)
        {
            var date=DateTime.UtcNow.AddDays(-age).AddMinutes(-90);
            db.Tasks.Add(new Tasks {Client=who,Driver=courier,Area=area,Pickup=origin,Dropoff=destination,
                Category=category,DeliveryDetails="Sample "+category.ToLowerInvariant(),WeightKg=1.2,
                CreatedUtc=date,CurrentStatus=state,Distance=4,Amount=courier.CalculatePricing(4),
                PaidUtc=state=="Delivered"?date.AddMinutes(40):null,Rating=review==null?null:5,Review=review,
                ScheduledUtc=state=="Pending"?DateTime.UtcNow.AddHours(2):null});
        }
        AddOrder(client,driver,"Beirut","Sursock Museum","Gemmayzeh","Accepted",0,"Documents");
        AddOrder(client,driver,"Beirut","Hamra","Raouché","Pending",0,"Groceries");
        AddOrder(client,coast,"Byblos","Old Souk","Byblos Port","Canceled",2,"Parcel");
        AddOrder(client,cedar,"Beirut","Verdun","Zaitunay Bay","Delivered",1,"Food","Arrived warm and on time.");
        AddOrder(sample,coast,"Jounieh","Old Town","Kaslik","Delivered",9,"Fragile","Careful with my glassware.");
        AddOrder(sample,cedar,"Beirut","Badaro","Sodeco","Delivered",34,"Documents","Very clear updates.");
        AddOrder(sample,driver,"Beirut","Sanayeh","Mar Mikhael","Delivered",3,"Parcel","Quick and friendly.");
        if(!db.Promotions.Any(p=>p.Code=="CEDAR10")) db.Promotions.Add(new Promotion{Code="CEDAR10",Percent=10});
        db.Tickets.Add(new Ticket{Owner=client.UserId!,Subject="Change the pickup window",Body="Can I reschedule before my courier leaves?"});
        db.Tickets.Add(new Ticket{Owner=sample.UserId!,Subject="Missing receipt",Body="Where is my payment receipt?",Reply="Open My deliveries and select PDF receipt."});
        await db.SaveChangesAsync();
        await tx.CommitAsync();
    }
}
