using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using DeliveryApp.Models;

namespace DeliveryApp.Data;

public class ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : IdentityDbContext(options)
{
    public DbSet<DeliveryAudit> DeliveryAudits => Set<DeliveryAudit>();
    public DbSet<DispatchSettings> DispatchSettings => Set<DispatchSettings>();
    public DbSet<Driver> Drivers => Set<Driver>();
    public DbSet<Client> Clients => Set<Client>();
    public DbSet<Tasks> Tasks => Set<Tasks>();
    public DbSet<Pricing> Pricings => Set<Pricing>();

    public DbSet<Favorite> Favorites => Set<Favorite>();
    public DbSet<SavedAddress> Addresses => Set<SavedAddress>();
    public DbSet<Notice> Notices => Set<Notice>();
    public DbSet<Ticket> Tickets => Set<Ticket>();
    public DbSet<Promotion> Promotions => Set<Promotion>();
    public DbSet<ChatLine> Messages => Set<ChatLine>();
    public DbSet<Upload> Uploads => Set<Upload>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<Tasks>().ToTable("Tasks",table=>table.HasTrigger("TR_Tasks_DeliveryAudit"));
        builder.Entity<DeliveryAudit>().Property(t=>t.Amount).HasPrecision(12,2);
        builder.Entity<DeliveryAudit>().Property(t=>t.ProposedPrice).HasPrecision(12,2);
        builder.Entity<Tasks>().HasIndex(t=>t.StripeIntentId).IsUnique().HasFilter("[StripeIntentId] IS NOT NULL");
        builder.Entity<Tasks>().Property(t => t.Discount).HasPrecision(12,2);
        builder.Entity<Favorite>().HasOne<Client>().WithMany().HasForeignKey(x=>x.ClientId);
        builder.Entity<Favorite>().HasOne<Driver>().WithMany().HasForeignKey(x=>x.DriverId);
        builder.Entity<SavedAddress>().HasOne<Client>().WithMany().HasForeignKey(x=>x.ClientId);
        builder.Entity<Upload>().HasOne<Driver>().WithMany().HasForeignKey(x=>x.DriverId);
        builder.Entity<Upload>().HasOne<Tasks>().WithMany().HasForeignKey(x=>x.OrderId).OnDelete(DeleteBehavior.NoAction);
        builder.Entity<Client>().HasIndex(c => c.UserId).IsUnique();
        builder.Entity<Driver>().HasIndex(d => d.UserId).IsUnique();
        builder.Entity<Tasks>().Property(t=>t.ProposedPrice).HasPrecision(12,2);
        builder.Entity<Tasks>().Property(t => t.Amount).HasPrecision(12, 2);
        builder.Entity<Tasks>().Property(t => t.Distance).HasPrecision(8, 2);
    }
}


