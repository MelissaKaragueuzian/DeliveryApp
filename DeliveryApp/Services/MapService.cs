using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;



namespace DeliveryApp.Services;

public record Pin(double Lat,double Lng)
{
    public string Coordinates => FormattableString.Invariant($"{Lng:F5},{Lat:F5}");
}
public record Trip([Required] Pin Pickup,[Required] Pin Dropoff,int? DriverId,[Required] string Mode,[Required] string Category,double WeightKg,int? LengthCm,int? WidthCm,int? HeightCm,string PickupLabel,string DropoffLabel,string? Scheduled=null,string? Promo=null);
public record Place(string Label,Pin Point);
public record RoadEndpoint(Pin Requested,Pin RoadPoint,double OffsetMeters);
public record NavigationStep(string Instruction,string Maneuver,int DistanceMeters,Pin Start,Pin End);
public record Road(decimal Km,int Minutes,JsonElement Geometry,RoadEndpoint Start,RoadEndpoint End,IReadOnlyList<RoadEndpoint> Waypoints,IReadOnlyList<NavigationStep>? Steps=null,double Seconds=0);
public sealed class MappingQuotaException : HttpRequestException
{
    public MappingQuotaException() : base("Daily Google Maps quota reached.",null,System.Net.HttpStatusCode.TooManyRequests) {}
}
public record Prediction(string Id,string Label);
public record RouteShipment(int Id,Pin Pickup,Pin Dropoff,bool Collected,DateTime? Scheduled,double Weight);
public record OptimizedStop(int Id,bool Drop,Pin Point);
public record OptimizedPlan(List<OptimizedStop> Stops,JsonElement? Geometry,decimal? Km,int? Minutes,string? Message);

public sealed class MapService(IConfiguration config) : IDisposable
{
    private readonly HttpClient client=new(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(15),MaxResponseContentBufferSize=4_000_000};
    private readonly SemaphoreSlim gate=new(4);
    private long requests,errors;
    private readonly object quotaLock=new();
    private DateTime quotaDay=DateTime.UtcNow.Date;
    private readonly Dictionary<string,int> quotaCounts=new();
    private readonly Dictionary<string,DateTime> blockedUntil=new();
    private readonly HashSet<string> quotaBlocked=new();
    public bool Configured=>!string.IsNullOrWhiteSpace(config["GoogleMaps:ServerKey"]);
    public long Requests=>Interlocked.Read(ref requests);
    public long Errors=>Interlocked.Read(ref errors);

    private async Task<JsonElement> Send(string url,object? body,string? fields,CancellationToken token)
    {
        if(!Configured)throw new HttpRequestException("Google Maps configuration is missing.");
        var api=new Uri(url).Host;
        lock(quotaLock)
        {
            if(quotaDay!=DateTime.UtcNow.Date){quotaDay=DateTime.UtcNow.Date;quotaCounts.Clear();blockedUntil.Clear();quotaBlocked.Clear();}
            if(blockedUntil.TryGetValue(api,out var until)&&until>DateTime.UtcNow)
            {
                if(quotaBlocked.Contains(api))throw new MappingQuotaException();
                throw new HttpRequestException("Google Maps authorization is unavailable.");
            }
            var limit=Math.Clamp(config.GetValue("GoogleMaps:DailyServerRequestLimit",90),1,100000);
            if(quotaCounts.GetValueOrDefault(api)>=limit)
                throw new MappingQuotaException();
            quotaCounts[api]=quotaCounts.GetValueOrDefault(api)+1;
        }
        await gate.WaitAsync(token);
        try{
            using var req=new HttpRequestMessage(body==null?HttpMethod.Get:HttpMethod.Post,url);
            req.Headers.Add("X-Goog-Api-Key",config["GoogleMaps:ServerKey"]);
            if(fields!=null)req.Headers.Add("X-Goog-FieldMask",fields);

            if(body!=null)req.Content=JsonContent.Create(body);
            Interlocked.Increment(ref requests);
            using var response=await client.SendAsync(req,token);
            if(!response.IsSuccessStatusCode)
            {
                if((int)response.StatusCode==429 || (int)response.StatusCode==403 || (int)response.StatusCode==400)
                {
                    var invalid=false;
                    if((int)response.StatusCode==400)
                    {
                        using var failure=JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(token));
                        if(failure.RootElement.TryGetProperty("error",out var error)&&error.TryGetProperty("details",out var details))
                            invalid=details.EnumerateArray().Any(d=>d.TryGetProperty("reason",out var reason)&&reason.GetString()=="API_KEY_INVALID");
                    }
                    if(invalid||(int)response.StatusCode==403||(int)response.StatusCode==429)
                        lock(quotaLock)
                        {
                            blockedUntil[api]=invalid?DateTime.UtcNow.AddMinutes(10):DateTime.UtcNow.Date.AddDays(1);
                            if((int)response.StatusCode==429)quotaBlocked.Add(api);else quotaBlocked.Remove(api);
                        }
                }
                if((int)response.StatusCode==429)throw new MappingQuotaException();
                throw new HttpRequestException("Google Maps request failed.",null,response.StatusCode);
            }
            using var doc=JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(token));
            return doc.RootElement.Clone();
        }catch{Interlocked.Increment(ref errors);throw;}finally{gate.Release();}
    }

    public async Task<List<Prediction>> Autocomplete(string input,CancellationToken token)
    {
        var root=await Send("https://places.googleapis.com/v1/places:autocomplete",new{input,includedRegionCodes=new[]{"lb"},languageCode="en"},"suggestions.placePrediction.placeId,suggestions.placePrediction.text",token);
        if(!root.TryGetProperty("suggestions",out var suggestions))return [];
        return suggestions.EnumerateArray().Where(x=>x.TryGetProperty("placePrediction",out _)).Select(x=>x.GetProperty("placePrediction"))
            .Select(p=>new Prediction(p.GetProperty("placeId").GetString()!,p.GetProperty("text").GetProperty("text").GetString()!)).ToList();
    }
    public async Task<Place> PlaceDetails(string id,CancellationToken token)
    {
        var p=await Send("https://places.googleapis.com/v1/places/"+Uri.EscapeDataString(id),null,"location,formattedAddress",token);
        return new Place(p.GetProperty("formattedAddress").GetString()!,ReadPin(p.GetProperty("location")));
    }
    public async Task<List<Place>> Search(string input,CancellationToken token)
    {
        var root=await Send("https://places.googleapis.com/v1/places:searchText",new{textQuery=input+" Lebanon",regionCode="LB",pageSize=6},"places.formattedAddress,places.location",token);
        if(!root.TryGetProperty("places",out var places))return [];
        return places.EnumerateArray().Select(p=>new Place(p.GetProperty("formattedAddress").GetString()!,ReadPin(p.GetProperty("location")))).Where(p=>Lebanon.Locate(p.Point)!=null).ToList();
    }
    private static Pin ReadPin(JsonElement p)=>new(p.GetProperty("latitude").GetDouble(),p.GetProperty("longitude").GetDouble());
    private static object Waypoint(Pin p)=>new{location=new{latLng=new{latitude=p.Lat,longitude=p.Lng}}};
    private static object Location(Pin p)=>new{latitude=p.Lat,longitude=p.Lng};
    public async Task<string> Street(Pin pin,CancellationToken token)
    {
        // Geocoding v4 allows authentication through the API-key header.
        var root=await Send(FormattableString.Invariant($"https://geocode.googleapis.com/v4/geocode/location/{pin.Lat:F6},{pin.Lng:F6}"),null,"results.formattedAddress",token);
        return root.TryGetProperty("results",out var results)&&results.GetArrayLength()>0?results[0].GetProperty("formattedAddress").GetString()??"":"";
    }

    public Task<Road> Route(Trip trip,CancellationToken token)=>Compute([trip.Pickup,trip.Dropoff],token);
    public async Task<Road> Compute(IReadOnlyList<Pin> points,CancellationToken token)
        =>(await ComputeRoutes(points,false,token))[0];

    public Task<List<Road>> Navigate(Pin origin,Pin destination,CancellationToken token)
        =>ComputeRoutes([origin,destination],true,token);

    private async Task<List<Road>> ComputeRoutes(IReadOnlyList<Pin> points,bool navigation,CancellationToken token)
    {
        if(points.Count<2||points.Count>26)throw new InvalidDataException("Invalid stop count.");
        var mask="routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.startLocation.latLng,routes.legs.endLocation.latLng";
        if(navigation)mask+=",routes.legs.steps.distanceMeters,routes.legs.steps.startLocation.latLng,routes.legs.steps.endLocation.latLng,routes.legs.steps.navigationInstruction";
        var r=await Send("https://routes.googleapis.com/directions/v2:computeRoutes",new{
            origin=Waypoint(points[0]),destination=Waypoint(points[^1]),intermediates=points.Skip(1).Take(points.Count-2).Select(Waypoint).ToArray(),
            travelMode="DRIVE",routingPreference=navigation?"TRAFFIC_AWARE_OPTIMAL":"TRAFFIC_AWARE",computeAlternativeRoutes=navigation,
            polylineQuality="HIGH_QUALITY",polylineEncoding="ENCODED_POLYLINE"
        },mask,token);
        if(!r.TryGetProperty("routes",out var returned)||returned.GetArrayLength()==0)
            throw new InvalidDataException("Google could not find a driving route between your selected points.");
        var roads=new List<Road>();
        foreach(var route in returned.EnumerateArray())
        {
            try{roads.Add(ReadRoad(route,points,navigation));}
            catch(Exception e) when(e is InvalidDataException or JsonException or KeyNotFoundException or InvalidOperationException or FormatException or IndexOutOfRangeException){}
        }
        if(roads.Count==0)throw new InvalidDataException("Google returned no verified driving routes.");
        return roads.OrderBy(road=>road.Seconds).ThenBy(road=>road.Km).ToList();
    }

    private static Road ReadRoad(JsonElement route,IReadOnlyList<Pin> points,bool navigation)
    {
        var seconds=double.Parse(route.GetProperty("duration").GetString()!.TrimEnd('s'),CultureInfo.InvariantCulture);
        var geometry=Decode(route.GetProperty("polyline").GetProperty("encodedPolyline").GetString()!);
        var coordinates=geometry.GetProperty("coordinates");
        var legs=route.GetProperty("legs");
        if(coordinates.GetArrayLength()<2||legs.GetArrayLength()!=points.Count-1)
            throw new InvalidDataException("Google returned an incomplete driving route.");
        var start=ReadPin(legs[0].GetProperty("startLocation").GetProperty("latLng"));
        var end=ReadPin(legs[legs.GetArrayLength()-1].GetProperty("endLocation").GetProperty("latLng"));
        Pin Vertex(JsonElement vertex)=>new(vertex[1].GetDouble(),vertex[0].GetDouble());
        if(Meters(start,Vertex(coordinates[0]))>35||Meters(end,Vertex(coordinates[coordinates.GetArrayLength()-1]))>35)
            throw new InvalidDataException("The driving route endpoints could not be verified.");
        var access=new List<RoadEndpoint>{new(points[0],start,Math.Round(Meters(points[0],start)))};
        for(var i=1;i<points.Count;i++){
            var legEnd=ReadPin(legs[i-1].GetProperty("endLocation").GetProperty("latLng"));
            if(i<points.Count-1){
                var nextStart=ReadPin(legs[i].GetProperty("startLocation").GetProperty("latLng"));
                if(Meters(points[i],nextStart)>Meters(points[i],legEnd))legEnd=nextStart;
            }
            access.Add(new(points[i],legEnd,Math.Round(Meters(points[i],legEnd))));
        }
        var steps=new List<NavigationStep>();
        if(navigation)
        {
            foreach(var leg in legs.EnumerateArray())
            {
                if(!leg.TryGetProperty("steps",out var returnedSteps))continue;
                foreach(var step in returnedSteps.EnumerateArray())
                {
                    if(!step.TryGetProperty("startLocation",out var from)||!step.TryGetProperty("endLocation",out var to))continue;
                    var instruction=step.TryGetProperty("navigationInstruction",out var info)&&info.TryGetProperty("instructions",out var description)?description.GetString()??"":"";
                    var maneuver=info.ValueKind==JsonValueKind.Object&&info.TryGetProperty("maneuver",out var kind)?kind.GetString()??"":"";
                    steps.Add(new(instruction,maneuver,step.TryGetProperty("distanceMeters",out var distance)?distance.GetInt32():0,
                        ReadPin(from.GetProperty("latLng")),ReadPin(to.GetProperty("latLng"))));
                }
            }
        }
        return new(Math.Round(route.GetProperty("distanceMeters").GetDecimal()/1000,2),Math.Max(1,(int)Math.Ceiling(seconds/60)),geometry,
            access[0],access[^1],access,steps,seconds);
    }
    private static double Meters(Pin a,Pin b)
    {
        static double Rad(double value)=>value*Math.PI/180;
        var h=Math.Pow(Math.Sin(Rad(b.Lat-a.Lat)/2),2)+Math.Cos(Rad(a.Lat))*Math.Cos(Rad(b.Lat))*Math.Pow(Math.Sin(Rad(b.Lng-a.Lng)/2),2);
        return 12_742_000*Math.Asin(Math.Sqrt(Math.Clamp(h,0,1)));
    }
    public async Task<JsonElement[]> DispatchRoute(IReadOnlyList<Pin> points,CancellationToken token)=>[(await Compute(points,token)).Geometry];

    private static JsonElement Decode(string encoded)
    {
        var coordinates=new List<double[]>();int index=0,lat=0,lng=0;
        int Next(){int value=0,shift=0,b;do{if(index>=encoded.Length||shift>30)throw new InvalidDataException("Invalid polyline.");b=encoded[index++]-63;value|=(b&31)<<shift;shift+=5;}while(b>=32);return (value&1)!=0?~(value>>1):value>>1;}
        while(index<encoded.Length){lat+=Next();lng+=Next();coordinates.Add([lng/1e5,lat/1e5]);}
        return JsonSerializer.SerializeToElement(new{type="LineString",coordinates});
    }

    public async Task<OptimizedPlan> Optimize(Pin start,List<RouteShipment> shipments,double capacity,CancellationToken token)
    {
        var stops=DeliveryRoutePlanner.Order(start,shipments,capacity,DateTime.UtcNow);
        var expected=shipments.Sum(s=>s.Collected?1:2);
        var message=stops.Count!=expected?"Some packages exceed the remaining vehicle capacity. Review those deliveries individually.":null;
        if(stops.Count==0)return new(stops,null,null,null,message);
        var points=new[]{start}.Concat(stops.Select(s=>s.Point)).ToArray();
        try
        {
            var coordinates=new List<double[]>();decimal km=0;int minutes=0;
            for(var i=0;i<points.Length-1;i+=25)
            {
                var section=points.Skip(i).Take(26).ToArray();
                var road=await Compute(section,token);
                km+=road.Km;minutes+=road.Minutes;
                coordinates.AddRange(road.Geometry.GetProperty("coordinates").EnumerateArray().Select(p=>new[]{p[0].GetDouble(),p[1].GetDouble()}));
            }
            return new(stops,JsonSerializer.SerializeToElement(new{type="LineString",coordinates}),km,minutes,message);
        }
        catch(Exception e) when(e is HttpRequestException or InvalidDataException or OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        {
            return new(stops,null,null,null,(message==null?"":message+" ")+"Road route unavailable. Stop order uses geographic distance.");
        }
    }
    public void Dispose(){client.Dispose();gate.Dispose();}
}


