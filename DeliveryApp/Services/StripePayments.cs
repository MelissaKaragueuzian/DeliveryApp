using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;
using DeliveryApp.Models;
using Stripe;
using Stripe.Checkout;

namespace DeliveryApp.Services;

public sealed class StripePayments(IConfiguration config, ApplicationDbContext db, DeliveryEvents events)
{
    public string? PublicKey => config["Stripe:PublishableKey"];
    public bool Enabled => PublicKey?.StartsWith("pk_test_",StringComparison.Ordinal)==true &&
        config["Stripe:SecretKey"]?.StartsWith("sk_test_",StringComparison.Ordinal)==true;
    private SessionService Sessions => Enabled ? new(new StripeClient(config["Stripe:SecretKey"])) :
        throw new InvalidOperationException("Test checkout unavailable.");
    private static long Cents(Tasks t) => checked((long)(t.Amount*100m));
    public static bool Payable(Tasks t) => t.CurrentStatus=="Delivered" && t.Method=="Stripe" && t.Amount>=.50m;
    private static Dictionary<string,string> Tags(Tasks t) => new()
    {
        ["project"]="delivery_app", ["order_id"]=t.TasksId.ToString(), ["driver_id"]=t.DriverId?.ToString() ?? ""
    };

    public async Task<Session> Open(Tasks t)
    {
        if (t.CheckoutId!=null)
        {
            var existing=await Retrieve(t);
            if (existing.Status!="expired") return existing;
        }
        var session=await Sessions.CreateAsync(new SessionCreateOptions {
            CustomerEmail=t.Client.Email,
            UiMode="elements", Mode="payment", PaymentMethodTypes=["card"],
            ClientReferenceId=t.TasksId.ToString(), Metadata=Tags(t),
            PaymentIntentData=new() { Metadata=Tags(t) },
            LineItems=[new() { Quantity=1, PriceData=new() {
                Currency="usd", UnitAmount=Cents(t), ProductData=new() { Name=$"Delivery #{t.TasksId}" }
            }}]
        },new RequestOptions { IdempotencyKey=$"delivery-elements-{t.TasksId}-{t.CreatedUtc.Ticks}-{Convert.ToHexString(t.Version)}" });
        Check(t,session);
        t.CheckoutId=session.Id;
        await db.SaveChangesAsync();
        return session;
    }

    private static void Check(Tasks t,Session s)
    {
        if (!Payable(t) || s.Livemode || s.Mode!="payment" || !s.Id.StartsWith("cs_test_",StringComparison.Ordinal) ||
            s.ClientReferenceId!=t.TasksId.ToString() || s.AmountTotal!=Cents(t) || s.Currency!="usd" ||
            Tags(t).Any(tag=>s.Metadata?.GetValueOrDefault(tag.Key)!=tag.Value))
            throw new InvalidDataException("Session mismatch.");
    }

    public async Task<Session> Retrieve(Tasks t)
    {
        var s=await Sessions.GetAsync(t.CheckoutId,new SessionGetOptions { Expand=["payment_intent"] });
        Check(t,s);
        if (s.Id!=t.CheckoutId) throw new InvalidDataException();
        return s;
    }

    // Both the browser return and a signed event use a fresh, server-side Stripe lookup.
    public async Task<bool> Verify(Tasks t)
    {
        if (t.PaidUtc!=null) return t.StripeIntentId!=null;
        if (t.CheckoutId==null) return false;
        var s=await Retrieve(t);
        if (s.Status!="complete" || s.PaymentStatus!="paid") return false;
        var pi=s.PaymentIntent;
        if (pi==null || pi.Livemode || pi.Status!="succeeded" || pi.Currency!="usd" ||
            pi.AmountReceived!=Cents(t) || Tags(t).Any(tag=>pi.Metadata?.GetValueOrDefault(tag.Key)!=tag.Value))
            throw new InvalidDataException();
        t.StripeIntentId=pi.Id;
        t.PaidUtc=DateTime.UtcNow;
        try { await events.Save(t.Client.UserId,$"Test payment recorded for #{t.TasksId}.",t.TasksId); }
        catch (DbUpdateConcurrencyException)
        {
            await db.Entry(t).ReloadAsync();
            return t.PaidUtc!=null && t.StripeIntentId==pi.Id;
        }
        return true;
    }

    public Event? SignedEvent(string body,string signature)
    {
        var secret=config["Stripe:WebhookSecret"];
        if (secret?.StartsWith("whsec_",StringComparison.Ordinal)!=true) return null;
        try { return EventUtility.ConstructEvent(body,signature,secret,300,false); }
        catch (Exception) { return null; }
    }
}

