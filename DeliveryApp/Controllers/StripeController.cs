using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;
using DeliveryApp.Services;

namespace DeliveryApp.Controllers;

public class StripeController(ApplicationDbContext db, StripePayments stripe) : Controller
{
    [HttpPost("/stripe/webhook"),IgnoreAntiforgeryToken,RequestSizeLimit(1048576)]
    public async Task<IActionResult> Webhook()
    {
        using var reader=new StreamReader(Request.Body);
        var evt=stripe.SignedEvent(await reader.ReadToEndAsync(),Request.Headers["Stripe-Signature"].ToString());
        if (evt==null || evt.Livemode) return BadRequest();
        if (evt.Type!="checkout.session.completed" || evt.Data?.Object is not Stripe.Checkout.Session s ||
            s.Metadata?.GetValueOrDefault("project")!="delivery_app") return Ok();
        if (s.Livemode || s.PaymentStatus!="paid" || s.Currency!="usd" ||
            s.Id?.StartsWith("cs_test_",StringComparison.Ordinal)!=true) return BadRequest();
        var t=await db.Tasks.Include(t=>t.Client).SingleOrDefaultAsync(t=>t.CheckoutId==s.Id);
        if (t==null) return Ok();
        if (!StripePayments.Payable(t) || s.ClientReferenceId!=t.TasksId.ToString() || s.AmountTotal!=t.Amount*100)
            return BadRequest();
        try { return await stripe.Verify(t) ? Ok() : StatusCode(503); }
        catch (Exception) { return StatusCode(503); }
    }
}
