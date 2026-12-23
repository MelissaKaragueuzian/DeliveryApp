using Microsoft.AspNetCore.Mvc;
using DeliveryApp.Models;
using System.Diagnostics;

namespace DeliveryApp.Controllers
{
    public class HomeController : Controller
    {
        public IActionResult Index()
        {
            if (User.IsInRole("Administrator")) return RedirectToAction("Dashboards","Admin");
            if (User.IsInRole("Client")) return RedirectToAction("Dashboard","Client");
            if (User.IsInRole("Driver")) return RedirectToAction("Dashboard","Driver");
            return RedirectToAction("Login","Account");
        }

        public IActionResult Status(int code) => View(code);

        public IActionResult Privacy() => RedirectToAction(nameof(Settings));
        public IActionResult Settings() => View("Privacy");

        [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
        public IActionResult Error()
        {
            return View(new ErrorViewModel
            {
                RequestId = Activity.Current?.Id ?? HttpContext.TraceIdentifier
            });
        }
    }
}

