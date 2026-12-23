namespace DeliveryApp.Services;

// Uses only local geographic distances to order stops. Road routing is requested
// separately so a quota failure never removes the driver's recommended sequence.
public static class DeliveryRoutePlanner
{
    private sealed record Stop(RouteShipment Shipment,bool Drop)
    {
        public Pin Point=>Drop?Shipment.Dropoff:Shipment.Pickup;
    }

    private static double Km(Pin a,Pin b)
    {
        static double Rad(double value)=>value*Math.PI/180;
        var x=Math.Pow(Math.Sin(Rad(b.Lat-a.Lat)/2),2)+Math.Cos(Rad(a.Lat))*Math.Cos(Rad(b.Lat))*Math.Pow(Math.Sin(Rad(b.Lng-a.Lng)/2),2);
        return 12742*Math.Asin(Math.Sqrt(Math.Clamp(x,0,1)));
    }

    public static List<OptimizedStop> Order(Pin start,IReadOnlyList<RouteShipment> shipments,double capacity,DateTime now)
    {
        var initial=shipments.Where(s=>s.Collected).Select(s=>s.Id).ToHashSet();
        var load=shipments.Where(s=>s.Collected).Sum(s=>s.Weight);
        var pending=shipments.SelectMany(s=>s.Collected?new[]{new Stop(s,true)}:new[]{new Stop(s,false),new Stop(s,true)}).ToList();
        var result=new List<Stop>();
        var picked=new HashSet<int>(initial);
        var position=start;
        var clock=now;
        // At each step choose the feasible stop with the earliest estimated arrival.
        // A fixed speed is used solely for ranking, never displayed as a road ETA.
        while(pending.Count>0)
        {
            var next=pending.Where(s=>s.Drop?picked.Contains(s.Shipment.Id):!picked.Contains(s.Shipment.Id)&&load+s.Shipment.Weight<=capacity+1e-6)
                .OrderBy(s=>Arrival(clock,position,s)).ThenBy(s=>Km(position,s.Point)).ThenBy(s=>s.Shipment.Id).FirstOrDefault();
            if(next==null)break; // oversized parcels remain individually visible
            clock=Arrival(clock,position,next);
            position=next.Point;
            if(next.Drop){picked.Remove(next.Shipment.Id);load-=next.Shipment.Weight;}
            else{picked.Add(next.Shipment.Id);load+=next.Shipment.Weight;}
            result.Add(next);pending.Remove(next);
        }

        // Improve the initial greedy sequence by adjacent swaps. Only adopt
        // a sequence that respects pickup precedence and vehicle load.
        for(var pass=0;pass<4;pass++)
        {
            var improved=false;
            var score=Score(result,start,shipments,initial,capacity,now);
            for(var i=0;i+1<result.Count;i++)
            {
                (result[i],result[i+1])=(result[i+1],result[i]);
                var candidate=Score(result,start,shipments,initial,capacity,now);
                if(candidate<score-0.001){score=candidate;improved=true;}
                else (result[i],result[i+1])=(result[i+1],result[i]);
            }
            if(!improved)break;
        }
        return result.Select(s=>new OptimizedStop(s.Shipment.Id,s.Drop,s.Point)).ToList();
    }

    private static DateTime Arrival(DateTime clock,Pin from,Stop stop)
    {
        var arrival=clock.AddMinutes(Km(from,stop.Point)/35*60);
        if(!stop.Drop&&stop.Shipment.Scheduled is DateTime scheduled&&scheduled>arrival)arrival=scheduled;
        return arrival;
    }

    private static double Score(IReadOnlyList<Stop> stops,Pin start,IReadOnlyList<RouteShipment> shipments,HashSet<int> initiallyPicked,double capacity,DateTime now)
    {
        var picked=new HashSet<int>(initiallyPicked);
        var load=shipments.Where(s=>s.Collected).Sum(s=>s.Weight);
        var position=start;var clock=now;double km=0;
        foreach(var stop in stops)
        {
            if(stop.Drop){if(!picked.Remove(stop.Shipment.Id))return double.PositiveInfinity;load-=stop.Shipment.Weight;}
            else{if(!picked.Add(stop.Shipment.Id))return double.PositiveInfinity;load+=stop.Shipment.Weight;if(load>capacity+1e-6)return double.PositiveInfinity;}
            km+=Km(position,stop.Point);clock=Arrival(clock,position,stop);position=stop.Point;
        }
        return (clock-now).TotalMinutes+km*.5;
    }
}
