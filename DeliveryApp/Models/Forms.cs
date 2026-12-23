using System.ComponentModel.DataAnnotations;

namespace DeliveryApp.Models;

public class Credentials
{
    public bool RememberMe { get; set; }
    [Required, EmailAddress, StringLength(200)] public string Email { get; set; } = "";
    [Required, DataType(DataType.Password), StringLength(128)]
    public string Password { get; set; } = "";
}

public class DriverVehicle
{
    [Required, StringLength(60), Display(Name="Vehicle type")] public string VehicleType { get; set; } = "";
    [Required, StringLength(24), Display(Name="Plate number")] public string Plate { get; set; } = "";
    [Required, StringLength(80), Display(Name="License details")] public string LicenseDetails { get; set; } = "";
}

public class Registration : Credentials
{
    public DriverVehicle? Vehicle { get; set; }
    [Required, StringLength(80)] public string Name { get; set; } = "";
    [Required, StringLength(100), Display(Name = "Contact information")]
    public string ContactInformation { get; set; } = "";
}

public class Profile : IValidatableObject
{
    [Required, StringLength(80)] public string Name { get; set; } = "";
    [Required, StringLength(100), Display(Name = "Contact information")] public string ContactInformation { get; set; } = "";
    [Required, StringLength(60), Display(Name = "Vehicle type")] public string VehicleType { get; set; } = "";
    [Required, StringLength(24), Display(Name = "Plate number")] public string Plate { get; set; } = "";
    [Required, StringLength(80), Display(Name = "License details")] public string LicenseDetails { get; set; } = "";
    [Required, StringLength(250), Display(Name = "Coverage")] public string Areas { get; set; } = "All Lebanon";
    [Range(0,23), Display(Name = "Start hour (Beirut)")] public int Start { get; set; }
    [Range(0,24), Display(Name = "End hour (Beirut)")] public int End { get; set; } = 24;
    [Required, RegularExpression("fixed|perKm"), Display(Name = "Pricing model")] public string PricingModel { get; set; } = "fixed";
    [Range(typeof(decimal),"0.50","1000"), Display(Name = "Rate (USD)")] public decimal Rate { get; set; }
    public bool Available { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (Start == End) yield return new("Use 0 to 24 for all day.");
        if (Areas.Split(',').Any(string.IsNullOrWhiteSpace)) yield return new("Enter each area between commas.");
        if (Rate != Math.Round(Rate,2)) yield return new("Use cents for the rate.");
    }
}

public class RequestForm
{
    [Required, RegularExpression("Parcel|Documents|Food|Fragile|Groceries")] public string Category { get; set; } = "Parcel";
    [Range(0.01,100)] public double WeightKg { get; set; } = 1;
    [Range(1,200)] public int? LengthCm { get; set; }
    [Range(1,200)] public int? WidthCm { get; set; }
    [Range(1,200)] public int? HeightCm { get; set; }
    [StringLength(400)] public string? Instructions { get; set; }

    public string? Scheduled { get; set; }


    [Required, StringLength(180)] public string Pickup { get; set; } = "";
    [Required, StringLength(180), Display(Name = "Drop-off")] public string Dropoff { get; set; } = "";
    [Required, StringLength(300), Display(Name = "Delivery details")] public string DeliveryDetails { get; set; } = "";
    public double? PickupLatitude { get; set; }
    public double? PickupLongitude { get; set; }
    public double? DropoffLatitude { get; set; }
    public double? DropoffLongitude { get; set; }

}



