using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DeliveryApp.Migrations
{
    /// <inheritdoc />
    public partial class NationwideDispatch : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "LastLatitude",
                table: "Drivers",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "LastLongitude",
                table: "Drivers",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "LocationUtc",
                table: "Drivers",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "DeliveryAudits",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    TaskId = table.Column<int>(type: "int", nullable: false),
                    DriverId = table.Column<int>(type: "int", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ProposedPrice = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: true),
                    Amount = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    ChangedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeliveryAudits", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "DispatchSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ReminderSeconds = table.Column<int>(type: "int", nullable: false),
                    ReservationMinutes = table.Column<int>(type: "int", nullable: false),
                    NearbyRadiusKm = table.Column<double>(type: "float", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DispatchSettings", x => x.Id);
                });
            migrationBuilder.Sql(@"CREATE TRIGGER dbo.TR_Tasks_DeliveryAudit ON dbo.Tasks AFTER INSERT, UPDATE AS
            BEGIN
                SET NOCOUNT ON;
                INSERT dbo.DeliveryAudits(TaskId,DriverId,Status,ProposedPrice,Amount,ChangedUtc)
                SELECT i.TasksId,i.DriverId,i.CurrentStatus,i.ProposedPrice,i.Amount,SYSUTCDATETIME()
                FROM inserted i LEFT JOIN deleted d ON i.TasksId=d.TasksId
                WHERE d.TasksId IS NULL OR i.CurrentStatus<>d.CurrentStatus OR ISNULL(i.DriverId,-1)<>ISNULL(d.DriverId,-1)
                    OR ISNULL(i.ProposedPrice,-1)<>ISNULL(d.ProposedPrice,-1) OR i.Amount<>d.Amount;
            END");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP TRIGGER IF EXISTS dbo.TR_Tasks_DeliveryAudit");
            migrationBuilder.DropTable(
                name: "DeliveryAudits");

            migrationBuilder.DropTable(
                name: "DispatchSettings");

            migrationBuilder.DropColumn(
                name: "LastLatitude",
                table: "Drivers");

            migrationBuilder.DropColumn(
                name: "LastLongitude",
                table: "Drivers");

            migrationBuilder.DropColumn(
                name: "LocationUtc",
                table: "Drivers");
        }
    }
}

