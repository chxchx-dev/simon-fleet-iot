using System.Net.Http.Json;
var url=Environment.GetEnvironmentVariable("API_URL")??"http://localhost:8080";
var key=Environment.GetEnvironmentVariable("DEVICE_API_KEY")??throw new InvalidOperationException("DEVICE_API_KEY required");
var scenario=Environment.GetEnvironmentVariable("SCENARIO")??"low-fuel";
using var http=new HttpClient {BaseAddress=new Uri(url),Timeout=TimeSpan.FromSeconds(10)};
http.DefaultRequestHeaders.Add("X-Device-Key",key);
var fuel=Enumerable.Repeat(40d,8).ToArray(); fuel[0]=8;
var start=DateTimeOffset.UtcNow;
for(int tick=0;;tick++) {
    for(int i=0;i<8;i++) {
        if(scenario=="disconnected" && i==0 && tick>2) continue;
        if(tick>0) fuel[i]=Math.Max(0.05,fuel[i]-(i==0&&scenario=="low-fuel"?0.04:0.001));
        if(scenario=="refuel" && tick==5 && i==0) fuel[i]=50;
        var data=new {eventId=Guid.NewGuid(),deviceId=$"DEV-DEMO-{i+1:0000}",recordedAt=DateTimeOffset.UtcNow,latitude=10.98+0.025*Math.Sin(tick*.03+i),longitude=-74.80+0.02*Math.Cos(tick*.03+i),speed=30+20*Math.Abs(Math.Sin(tick*.1+i)),fuelLiters=fuel[i],temperature=75+i};
        try {using var response=await http.PostAsJsonAsync("/api/v1/telemetry",data); Console.WriteLine($"{data.deviceId} {response.StatusCode} {fuel[i]:F2} L");
          if(scenario=="duplicate" && i==0) {using var duplicate=await http.PostAsJsonAsync("/api/v1/telemetry",data); Console.WriteLine(await duplicate.Content.ReadAsStringAsync());}}
        catch(HttpRequestException ex){Console.WriteLine(ex.Message);} catch(TaskCanceledException){Console.WriteLine("Timeout");}
    }
    await Task.Delay(3000);
}
