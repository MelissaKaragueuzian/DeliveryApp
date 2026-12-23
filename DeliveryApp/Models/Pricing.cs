namespace DeliveryApp.Models;

public class Pricing
{
    public int PricingId { get; set; }
    public string PricingModel { get; set; } = "";
    public double Rate { get; set; }
    public int DriverId { get; set; }
    public Driver Driver { get; set; } = null!;
}
