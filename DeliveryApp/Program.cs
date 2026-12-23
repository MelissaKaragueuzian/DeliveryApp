using DeliveryApp.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Data;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddIdentity<IdentityUser, IdentityRole>(options =>
{
    options.Password.RequiredLength = 12;
    options.User.RequireUniqueEmail = true;
}).AddEntityFrameworkStores<ApplicationDbContext>().AddDefaultTokenProviders();
builder.Services.ConfigureApplicationCookie(options =>
{
    options.LoginPath = "/Account/Login";
    var validate = options.Events.OnValidatePrincipal;
    options.Events.OnValidatePrincipal = async context =>
    {
        await validate(context);
        if (context.Principal == null) return;
        var database = context.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>();
        var id = context.Principal.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (await database.Users.AnyAsync(u => u.Id == id && u.LockoutEnd > DateTimeOffset.UtcNow)
            || await database.Drivers.AnyAsync(d => d.UserId == id && d.State == "Blocked"))
        {
            context.RejectPrincipal();
            context.Response.Cookies.Delete(context.Options.Cookie.Name!);
        }
    };
    options.Events.OnRedirectToAccessDenied = context =>
    {
        context.Response.StatusCode = 403;
        return Task.CompletedTask;
    };
});
builder.Services.AddControllersWithViews(o => o.Filters.Add(new AutoValidateAntiforgeryTokenAttribute()));
QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;
builder.Services.AddSignalR();
builder.Services.AddScoped<DeliveryEvents>();
builder.Services.AddHostedService<DispatchReminder>();
builder.Services.AddHttpClient();
builder.Services.AddScoped<StripePayments>();
builder.Services.AddSingleton<DeliveryApp.Services.MapService>();
var app = builder.Build();
if (args.Contains("--verify-database"))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    if (!await db.Database.CanConnectAsync())
        throw new InvalidOperationException("Database connection failed. Check local database configuration and setup.");
    if ((await db.Database.GetPendingMigrationsAsync()).Any())
        throw new InvalidOperationException("Database has pending migrations. Run the documented setup command.");
    await db.Tasks.AsNoTracking().AnyAsync();
    Console.WriteLine("Database connectivity and migration status verified.");
    return;
}

if (args.Contains("--seed-showcase") && app.Environment.IsDevelopment())
{
    using var scope=app.Services.CreateScope();
    await Showcase.Add(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>(),
        scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>());
    return;
}

if (args.Contains("--setup") || args.Contains("--change-demo-password"))
{
    using var scope = app.Services.CreateScope();
    var services = scope.ServiceProvider;
    var db = services.GetRequiredService<ApplicationDbContext>();
    if (db.Database.GetDbConnection().Database is not ("DeliveryPortfolio2026" or "RouteFlowPortfolioPreview"))
        throw new InvalidOperationException("Setup is restricted to the local delivery portfolio databases.");
    var users = services.GetRequiredService<UserManager<IdentityUser>>();
    const string email = "admin@example.test";
    if (args.Contains("--change-demo-password"))
    {
        var account = await users.FindByNameAsync(email);
        if (account == null || !await users.IsInRoleAsync(account, "Administrator"))
            throw new InvalidOperationException("Run setup first.");
        var newPassword = Environment.GetEnvironmentVariable("DELIVERY_ADMIN_PASSWORD")
            ?? throw new InvalidOperationException("Set DELIVERY_ADMIN_PASSWORD.");
        var token = await users.GeneratePasswordResetTokenAsync(account);
        Check(await users.ResetPasswordAsync(account, token, newPassword));
        return;
    }
    await db.Database.MigrateAsync();
    var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
    foreach (var role in new[] { "Client", "Driver", "Administrator" })
        if (!await roles.RoleExistsAsync(role))
            Check(await roles.CreateAsync(new IdentityRole(role)));

    if (await users.FindByNameAsync(email) == null)
    {
        var password = Environment.GetEnvironmentVariable("DELIVERY_ADMIN_PASSWORD")
            ?? throw new InvalidOperationException("Set DELIVERY_ADMIN_PASSWORD for initial setup.");
        using var transaction = await db.Database.BeginTransactionAsync();
        var admin = new IdentityUser { Email = email, UserName = email };
        Check(await users.CreateAsync(admin, password));
        Check(await users.AddToRoleAsync(admin, "Administrator"));
        await transaction.CommitAsync();
    }
    return;
}

app.UseExceptionHandler("/Home/Error");
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
app.UseStaticFiles();
app.UseStatusCodePagesWithReExecute("/Home/Status", "?code={0}");
app.UseRouting();
app.UseAuthentication();

app.UseAuthorization();
app.MapHub<DeliveryHub>("/delivery-events");
app.MapControllerRoute("default", "{controller=Home}/{action=Index}/{id?}");
app.Run();

static void Check(IdentityResult result)
{
    if (!result.Succeeded)
        throw new InvalidOperationException(string.Join(" ", result.Errors.Select(e => e.Description)));
}

