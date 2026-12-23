namespace DeliveryApp.Models;

public class DeliveryAudit
{
    public int Id {get;set;}
    public int TaskId {get;set;}
    public int? DriverId {get;set;}
    public string Status {get;set;}="";
    public decimal? ProposedPrice {get;set;}
    public decimal Amount {get;set;}
    public DateTime ChangedUtc {get;set;}
}

public class DispatchSettings
{
    public int Id {get;set;}
    public int ReminderSeconds {get;set;}=60;
    public int ReservationMinutes {get;set;}=5;
    public double NearbyRadiusKm {get;set;}=2;
}
