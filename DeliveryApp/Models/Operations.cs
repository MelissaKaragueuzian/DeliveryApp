using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace DeliveryApp.Models;

[Index(nameof(ClientId),nameof(DriverId),IsUnique=true)]
public class Favorite
{
    public int Id { get; set; }
    public int ClientId { get; set; }
    public int DriverId { get; set; }
}

public class SavedAddress
{
    public int Id { get; set; }
    public int ClientId { get; set; }
    public string Label { get; set; } = "";
    public string Area { get; set; } = "";
    public double Lat { get; set; }
    public double Lng { get; set; }
}

public class Promotion
{
    [Key, StringLength(20)] public string Code { get; set; } = "";
    public int Percent { get; set; }
    public bool Active { get; set; } = true;
}

public class Ticket
{
    public int Id { get; set; }
    public string Owner { get; set; } = "";
    public string Subject { get; set; } = "";
    public string Body { get; set; } = "";
    public DateTime Created { get; set; } = DateTime.UtcNow;
    public string? Reply { get; set; }
}

[Index(nameof(Owner),nameof(Seen))]
public class Notice
{
    public int Id { get; set; }
    [MaxLength(450)] public string Owner { get; set; } = "";
    public string Body { get; set; } = "";
    public int? OrderId { get; set; }
    public bool Seen { get; set; }
    public DateTime Created { get; set; } = DateTime.UtcNow;
}

public class ChatLine
{
    public int Id { get; set; }
    public int TasksId { get; set; }
    public Tasks Order { get; set; } = null!;
    public string Author { get; set; } = "";
    public string Body { get; set; } = "";
    public DateTime Created { get; set; } = DateTime.UtcNow;
}

public class Upload
{
    public int Id { get; set; }
    public int DriverId { get; set; }
    public int? OrderId { get; set; }
    public byte[] Bytes { get; set; } = [];
    public DateTime Created { get; set; } = DateTime.UtcNow;
}

