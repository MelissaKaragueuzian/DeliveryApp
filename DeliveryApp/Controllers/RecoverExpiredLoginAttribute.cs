using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Core.Infrastructure;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ViewFeatures;

namespace DeliveryApp.Controllers;

// Antiforgery validation happens before the action. Never replay the rejected credentials.
[AttributeUsage(AttributeTargets.Method)]
internal sealed class RecoverExpiredLoginAttribute : Attribute, IAlwaysRunResultFilter
{
    public void OnResultExecuting(ResultExecutingContext context)
    {
        if (context.Result is not IAntiforgeryValidationFailedResult) return;

        var data = context.HttpContext.RequestServices.GetRequiredService<ITempDataDictionaryFactory>()
            .GetTempData(context.HttpContext);
        data["Message"] = context.HttpContext.User.Identity?.IsAuthenticated == true
            ? "You signed in from another tab. To use a second account, open a private window."
            : "Your sign-in form expired. Please enter your details again.";
        data.Save();
        context.Result = new RedirectToActionResult(nameof(AccountController.Login), "Account", null);
    }

    public void OnResultExecuted(ResultExecutedContext context) { }
}
