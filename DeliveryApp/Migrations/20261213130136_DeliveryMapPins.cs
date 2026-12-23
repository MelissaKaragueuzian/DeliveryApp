using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DeliveryApp.Migrations
{
    /// <inheritdoc />
    public partial class DeliveryMapPins : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DrivingMinutes",
                table: "Tasks",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "DropoffLatitude",
                table: "Tasks",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "DropoffLongitude",
                table: "Tasks",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "PickupLatitude",
                table: "Tasks",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "PickupLongitude",
                table: "Tasks",
                type: "float",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DrivingMinutes",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "DropoffLatitude",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "DropoffLongitude",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "PickupLatitude",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "PickupLongitude",
                table: "Tasks");
        }
    }
}
