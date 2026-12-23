using QuestPDF.Fluent;
using QuestPDF.Helpers;
using DeliveryApp.Models;

namespace DeliveryApp.Services;

public static class DeliveryFiles
{
    public static async Task<byte[]?> Read(IFormFile file)
    {
        if(file.Length is < 10 or > 2097152 || file.ContentType!="image/jpeg") return null;
        using var stream=new MemoryStream();
        await file.CopyToAsync(stream);
        var bytes=stream.ToArray();
        return bytes[0]==255 && bytes[1]==216 && bytes[2]==255 && bytes[^2]==255 && bytes[^1]==217 ? bytes : null;
    }

    public static byte[] Receipt(Tasks t) => Document.Create(document=>document.Page(page=>
    {
        page.Size(PageSizes.A5);
        page.Margin(34);
        page.Header().Text("RouteFlow").FontColor("#D51036").Bold().FontSize(24);
        page.Content().PaddingVertical(28).Column(col=>
        {
            col.Spacing(12);
            col.Item().Text($"Receipt #{t.TasksId}").FontSize(18).Bold();
            col.Item().Text($"Paid {t.PaidUtc:dd MMM yyyy HH:mm} UTC");
            col.Item().Text(t.Method=="Stripe"?"Stripe Checkout · test mode":"Cash on delivery");
            if (t.StripeIntentId!=null) col.Item().Text($"Transaction {t.StripeIntentId}").FontSize(9);
            col.Item().LineHorizontal(1).LineColor("#DDDDDD");
            col.Item().Text($"Road distance     {t.Distance:F2} km");
            col.Item().Text($"{t.PriceBasis ?? "Delivery"}     USD {t.Amount+(t.Discount??0):F2}");
            if(t.Discount>0) col.Item().Text($"Promotion {t.Promo}     −USD {t.Discount:F2}");
            col.Item().LineHorizontal(1);
            col.Item().Text($"Total paid     USD {t.Amount:F2}").Bold().FontSize(16);
        });
        page.Footer().Text("Local demonstration · No real funds transferred").FontSize(9);
    })).GeneratePdf();
}
