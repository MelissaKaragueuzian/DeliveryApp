namespace DeliveryApp.Models;

public class Driver
{
    public int DriverId { get; set; }
    public string? UserId { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string ContactInformation { get; set; } = "";
    public string VehicleType { get; set; } = "";
    public string Plate { get; set; } = "";
    public string LicenseDetails { get; set; } = "";
    public string PricingModel { get; set; } = "";
    public string AvailabilityHours { get; set; } = "";
    public string Areas { get; set; } = "";
    public double? LastLatitude { get; set; }
    public double? LastLongitude { get; set; }
    public DateTime? LocationUtc { get; set; }
    public bool Available { get; set; }
    public string State { get; set; } = "Pending";
    public ICollection<Tasks> AssignedTasks { get; set; } = new List<Tasks>();
    public Pricing Pricing { get; set; } = null!;

    public decimal CalculatePricing(decimal distance) =>
        Math.Round((decimal)Pricing.Rate * (PricingModel == "perKm" ? distance : 1), 2, MidpointRounding.AwayFromZero);

    public bool OnDuty(DateTime? at = null)
    {
        var hour = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(at ?? DateTime.UtcNow, "Asia/Beirut").Hour;
        var hours = AvailabilityHours.Split('-').Select(int.Parse).ToArray();
        return hours[0] < hours[1] ? hour >= hours[0] && hour < hours[1]
                                   : hour >= hours[0] || hour < hours[1];
    }


}

