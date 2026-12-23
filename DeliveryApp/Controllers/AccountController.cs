using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;
using DeliveryApp.Models;

namespace DeliveryApp.Controllers;

public class AccountController(ApplicationDbContext db, UserManager<IdentityUser> users,
    SignInManager<IdentityUser> signIn) : Controller
{
    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public IActionResult Login() => User.Identity?.IsAuthenticated == true ? RedirectToAction("Index","Home") : View();

    [HttpGet]
    public IActionResult Register() => View();

    [HttpPost, RecoverExpiredLogin]
    public async Task<IActionResult> Login(Credentials form)
    {
        if (!ModelState.IsValid) return View(form);
        var user = await users.FindByNameAsync(form.Email);
        if (user != null && !db.Drivers.Any(d => d.UserId == user.Id && d.State == "Blocked")
            && (await signIn.PasswordSignInAsync(user, form.Password, form.RememberMe, true)).Succeeded)
        {
            if (await users.IsInRoleAsync(user,"Administrator")) return RedirectToAction("Dashboards","Admin");
            if (await users.IsInRoleAsync(user,"Driver")) return RedirectToAction("Dashboard","Driver");
            return RedirectToAction("Dashboard","Client");
        }
        ModelState.AddModelError("", "Unable to sign in. Check your credentials or account status.");
        return View(form);
    }

    [HttpPost]
    public async Task<IActionResult> Logout()
    {
        await signIn.SignOutAsync();
        return RedirectToAction("Index","Home");
    }

    [HttpPost]
    public async Task<IActionResult> Register(Registration form, bool driver)
    {
        string role = driver ? "Driver" : "Client";
        string page = $"~/Views/{role}/Register.cshtml";
        if (driver && form.Vehicle == null) ModelState.AddModelError("", "Enter your vehicle and license information.");
        if (!ModelState.IsValid) return View(page,form);
        using var transaction = await db.Database.BeginTransactionAsync();
        var user = new IdentityUser { Email = form.Email, UserName = form.Email };
        var result = await users.CreateAsync(user, form.Password);
        if (result.Succeeded) result = await users.AddToRoleAsync(user,role);
        if (!result.Succeeded)
        {
            foreach (var error in result.Errors) ModelState.AddModelError("",error.Description);
            return View(page,form);
        }
        if (driver)
            db.Drivers.Add(new Driver { UserId = user.Id, Name = form.Name, Email = form.Email,
                ContactInformation = form.ContactInformation, VehicleType = form.Vehicle!.VehicleType,
                Plate = form.Vehicle.Plate, LicenseDetails = form.Vehicle.LicenseDetails, AvailabilityHours = "0-24", Pricing = new Pricing() });
        else
            db.Clients.Add(new Client { UserId = user.Id, Name = form.Name, Email = form.Email,
                ContactInformation = form.ContactInformation });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        await signIn.SignInAsync(user,false);
        TempData["Message"] = driver ? "Account created. Set your pricing and hours to request approval." : "Account created. You can now request a delivery.";
        return RedirectToAction(driver ? "ProfileSetup" : "Dashboard",role);
    }
}
