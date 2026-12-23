using System.ComponentModel.DataAnnotations;

namespace DeliveryApp.Models;

public class Tasks
{
    public int TasksId { get; set; }
    public int? DriverId { get; set; }
    public Driver? Driver { get; set; } = null!;
    public int ClientId { get; set; }
    public Client Client { get; set; } = null!;
    public string DeliveryDetails { get; set; } = "";
    public string Pickup { get; set; } = "";
    public string Dropoff { get; set; } = "";
    public string Area { get; set; } = "";
    public double? PickupLatitude { get; set; }
    public double? PickupLongitude { get; set; }
    public double? DropoffLatitude { get; set; }
    public double? DropoffLongitude { get; set; }
    public int? DrivingMinutes { get; set; }
    public string? Category { get; set; }
    public string? Instructions { get; set; }
    public double? WeightKg { get; set; }
    public string? Dimensions { get; set; }
    public DateTime? ScheduledUtc { get; set; }
    public string? PriceBasis { get; set; }
    public string? Promo { get; set; }
    public decimal? Discount { get; set; }
    public string? ProtectedPin { get; set; }
    public int PinFailures { get; set; }
    public DateTime? RetryUtc { get; set; }
    public bool HasProof { get; set; }
    public string? RouteJson { get; set; }
    public decimal Distance { get; set; }
    public byte[]? RequestPhoto { get; set; }
    public DateTime? ReservationUntilUtc { get; set; }
    public decimal? ProposedPrice { get; set; }
    public int? PickupEtaMinutes { get; set; }
    public decimal Amount { get; set; }
    public string CurrentStatus { get; set; } = "Pending";
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
    public string Method { get; set; } = "Cash";
    public DateTime? PaidUtc { get; set; }
    [MaxLength(100)] public string? StripeIntentId { get; set; }
    public string? CheckoutId { get; set; }
    public int? Rating { get; set; }
    public string? Review { get; set; }
    [Timestamp] public byte[] Version { get; set; } = null!;

    public string[] NextSteps() => CurrentStatus switch
    {
        "Available" => ["Canceled"],
        "Awaiting price" => ["Canceled"],
        "Awaiting customer confirmation" => ["Canceled"],
        "Confirmed" => ["Heading to pickup", "Canceled"],
        "Pending" => ["Accepted", "Canceled"],
        "Accepted" => ["Heading to pickup", "Canceled"],
        "Heading to pickup" => ["Arrived at pickup", "Canceled"],
        "Arrived at pickup" => ["Picked up", "Canceled"],
        "Picked up" => ["Out for delivery", "Canceled"],
        "Out for delivery" => ["Arrived at destination", "Canceled"],
        "Arrived at destination" => ["Delivered", "Canceled"],
        "In Progress" => ["Delivered", "Canceled"],
        _ => []
    };
}




