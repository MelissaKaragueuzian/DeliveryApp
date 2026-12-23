using System.ComponentModel.DataAnnotations;

namespace DeliveryApp.Models;

public class ContactForm
{
    [Required, StringLength(80)] public string Name { get; set; } = "";
    [Required, StringLength(100), Display(Name="Contact information")] public string ContactInformation { get; set; } = "";
}

public class Client
{
    public int ClientId { get; set; }
    public string? UserId { get; set; }
    public string Email { get; set; } = "";
    public string Name { get; set; } = "";
    public string ContactInformation { get; set; } = "";
    public ICollection<Tasks> Tasks { get; set; } = new List<Tasks>();
}
