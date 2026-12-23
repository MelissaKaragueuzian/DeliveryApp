using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DeliveryApp.Migrations
{
    /// <inheritdoc />
    public partial class DriverOffers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PickupEtaMinutes",
                table: "Tasks",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ProposedPrice",
                table: "Tasks",
                type: "decimal(12,2)",
                precision: 12,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<byte[]>(
                name: "RequestPhoto",
                table: "Tasks",
                type: "varbinary(max)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReservationUntilUtc",
                table: "Tasks",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PickupEtaMinutes",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "ProposedPrice",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "RequestPhoto",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "ReservationUntilUtc",
                table: "Tasks");
        }
    }
}
