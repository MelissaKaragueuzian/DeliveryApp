using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;
using DeliveryApp.Models;
using DeliveryApp.Services;

namespace DeliveryApp.Controllers;

[Authorize(Roles="Client"),ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
public class PaymentsController(ApplicationDbContext db, UserManager<IdentityUser> users, StripePayments stripe) : Controller
{
    private IQueryable<Tasks> Mine => db.Tasks.Include(t=>t.Client).Include(t=>t.Driver).Where(t=>t.Client.UserId==users.GetUserId(User));

    public IActionResult History() => View(Mine.Where(t=>t.CurrentStatus=="Delivered")
        .OrderByDescending(t=>t.PaidUtc ?? t.CreatedUtc).ToList());

    public IActionResult Checkout(int id)
    {
        var t=Mine.SingleOrDefault(t=>t.TasksId==id);
        if (t==null || !StripePayments.Payable(t)) return NotFound();
        return View(t);
    }

    [HttpPost]
    public async Task<IActionResult> Session(int id, bool verifyOnly=false)
    {
        var t=await Mine.SingleOrDefaultAsync(t=>t.TasksId==id);
        if (t==null || !StripePayments.Payable(t)) return NotFound();
        if (!stripe.Enabled) return StatusCode(503);
        try
        {
            if (t.PaidUtc!=null || verifyOnly) return Json(new { paid=await stripe.Verify(t) });
            var s=await stripe.Open(t);
            if (s.Status=="complete") return Json(new {paid=await stripe.Verify(t)});
            if (s.Status!="open" || string.IsNullOrEmpty(s.ClientSecret)) return Conflict();
            return Json(new { key=stripe.PublicKey, secret=s.ClientSecret });
        }
        catch (Exception e) when (e is Stripe.StripeException or HttpRequestException or InvalidDataException
            or OperationCanceledException or DbUpdateException)
        {
            return StatusCode(503,new { unavailable=true });
        }
    }

}
