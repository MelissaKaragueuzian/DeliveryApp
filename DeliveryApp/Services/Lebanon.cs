using System.IO.Compression;
using System.Text.Json;

namespace DeliveryApp.Services;

public sealed record AreaInfo(string City, string District, string Governorate, string Cadaster, string Arabic)
{
    public string Country => "Lebanon";
    private static string Key(string s) => new(s.Normalize(System.Text.NormalizationForm.FormD)
        .Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());

    public bool CoveredBy(string coverage)
    {
        var names = new[] { City, District, Governorate, Cadaster }.Concat(Arabic.Split('|')).Select(Key).ToHashSet();
        return coverage.Split(',', StringSplitOptions.RemoveEmptyEntries).Select(Key).Any(k => k.Length > 0 &&
            names.Contains(k switch {
                "matn" or "elmeten" or "meten" or "elmetn" => "metn",
                "montliban" or "jabalebnen" or "jaballubnan" => "mountlebanon",
                "kesrwane" or "kesrouan" => "keserwan", "sidon" => "saida",
                "trablous" => "tripoli", "zahleh" => "zahle", "northlebanon" => "north",
                "southlebanon" => "south", "bekaavalley" or "beqaa" => "bekaa", _ => k }));
    }
}

// HDX Lebanon ADM3 (CRS84). Preserve holes and disconnected polygons.
public static class Lebanon
{
    private record Shape(AreaInfo Area, Pin[][] Rings, double West, double East, double South, double North);
    private static readonly List<Shape> Shapes = Load();
    private static List<Shape> Load()
    {
        using var stream = typeof(Lebanon).Assembly.GetManifestResourceStream("Lebanon.geojson.gz")!;
        using var gzip = new GZipStream(stream,CompressionMode.Decompress);
        using var doc = JsonDocument.Parse(gzip);
        var result = new List<Shape>();
        foreach (var feature in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            string Name(string key) => feature.GetProperty("properties").GetProperty(key).GetString() ?? "";
            var district = Name("adm2_name") switch { "El Meten"=>"Metn","Kesrwane"=>"Keserwan",var d=>d };
            var place = Name("adm3_name");
            var city = district == "Beirut" ? district : place.Split(' ')[0] switch {
                "Jounie" or "Jounieh" => "Jounieh", "Zahlé" or "Zahleh" => "Zahle",
                "Trablous" => "Tripoli", "Jbayl" => "Byblos", "Saida" when place.StartsWith("Saida E") => "Saida",
                _ => place };
            var area = new AreaInfo(city,district,Name("adm1_name"),place,
                string.Join('|',Name("adm1_name1"),Name("adm2_name1"),Name("adm3_name1")));
            var geometry = feature.GetProperty("geometry");
            var coordinates = geometry.GetProperty("coordinates");
            IEnumerable<JsonElement> polygons = geometry.GetProperty("type").GetString()=="Polygon"
                ? new[]{coordinates} : coordinates.EnumerateArray();
            foreach (var polygon in polygons)
            {
                var rings = polygon.EnumerateArray().Select(r=>r.EnumerateArray()
                    .Select(p=>new Pin(p[1].GetDouble(),p[0].GetDouble())).ToArray()).ToArray();
                var shell = rings[0];
                result.Add(new(area,rings,shell.Min(p=>p.Lng),shell.Max(p=>p.Lng),shell.Min(p=>p.Lat),shell.Max(p=>p.Lat)));
            }
        }
        return result;
    }

    public static AreaInfo? Locate(Pin p)
    {
        foreach (var shape in Shapes)
        {
            if (p.Lng < shape.West || p.Lng > shape.East || p.Lat < shape.South || p.Lat > shape.North) continue;
            bool inside = false;
            foreach (var ring in shape.Rings)
            {
                var a = ring[^1];
                foreach (var b in ring)
                {
                    if ((a.Lat > p.Lat) != (b.Lat > p.Lat) &&
                        p.Lng < (b.Lng-a.Lng)*(p.Lat-a.Lat)/(b.Lat-a.Lat)+a.Lng) inside = !inside;
                    a = b;
                }
            }
            if (inside) return shape.Area;
        }
        return null;
    }
}
