using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using DeliveryApp.Data;

namespace DeliveryApp.Migrations;

// The hand-written first migration differs from its designer snapshot.
[DbContext(typeof(ApplicationDbContext))]
[Migration("20261212163000_AlignPricing")]
public class AlignPricing : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            IF DB_NAME() NOT IN ('DeliveryPortfolio2026', 'RouteFlowPortfolioPreview') THROW 50000, 'Unexpected database.', 1;
            EXEC sp_rename 'dbo.Pricing', 'Pricings';
            CREATE UNIQUE INDEX UX_Pricings_Driver ON dbo.Pricings(DriverId);
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP INDEX UX_Pricings_Driver ON dbo.Pricings;
            EXEC sp_rename 'dbo.Pricings', 'Pricing';
            """);
    }
}
