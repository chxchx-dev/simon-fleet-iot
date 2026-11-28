using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
using Simon.Fleet.Infrastructure;
using Simon.Fleet.Api;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
var builder=WebApplication.CreateBuilder(args);
var config=builder.Configuration;
var secret=config["Security:JwtSecret"] ?? throw new InvalidOperationException("Security:JwtSecret required");
if(Encoding.UTF8.GetByteCount(secret)<32) throw new InvalidOperationException("JWT secret must have at least 32 bytes");
var deviceKey=config["Security:DeviceKey"] ?? throw new InvalidOperationException("Security:DeviceKey required");
if(deviceKey.Length<16) throw new InvalidOperationException("Device key too short");
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(new ManualJwt(secret,TimeProvider.System));
builder.Services.AddSingleton<IFuelPrediction,FuelPrediction>();
builder.Services.AddDbContext<FleetDb>(o=>o.UseNpgsql(config.GetConnectionString("Fleet") ?? throw new InvalidOperationException("ConnectionStrings:Fleet required")));
builder.Services.AddScoped<IFleetStore,FleetStore>();
builder.Services.AddAuthentication("ManualJwt").AddScheme<AuthenticationSchemeOptions,JwtHandler>("ManualJwt",_=>{});
builder.Services.AddAuthorization();
builder.Services.AddSignalR();
builder.Services.AddCors(o=>o.AddDefaultPolicy(p=>p.WithOrigins(config["Cors:Origin"] ?? "http://localhost:3000").AllowAnyHeader().AllowAnyMethod().AllowCredentials()));
builder.Services.AddProblemDetails();
var app=builder.Build();
app.UseExceptionHandler(); app.UseCors(); app.UseAuthentication(); app.UseAuthorization();
// Seed only in development. Replace EnsureCreated with migrations before deployment.
if(app.Environment.IsDevelopment() && config.GetValue<bool>("Demo:Enabled")) {
    using var scope=app.Services.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<FleetDb>();
    await db.Database.EnsureCreatedAsync();
    if(!await db.Users.AnyAsync()) {
        db.Users.AddRange(new User {Id=Guid.NewGuid(),Email="admin@demo.local",Role="Admin",PasswordHash=PasswordHasher.Hash(config["Demo:AdminPassword"] ?? throw new InvalidOperationException("Demo password required"))}, new User {Id=Guid.NewGuid(),Email="operator@demo.local",Role="Operator",PasswordHash=PasswordHasher.Hash(config["Demo:OperatorPassword"] ?? throw new InvalidOperationException("Demo password required"))});
    }
    if(!await db.Vehicles.AnyAsync()) for(int i=1;i<=8;i++) db.Vehicles.Add(new Vehicle {Id=Guid.NewGuid(),Plate=$"SIM-{i:000}",DeviceSerial=$"DEV-DEMO-{i:0000}",TankCapacity=60});
    await db.SaveChangesAsync();
}
app.MapGet("/health",async (FleetDb db,CancellationToken ct)=>await db.Database.CanConnectAsync(ct)?Results.Ok(new {status="ok"}):Results.StatusCode(503));
var api=app.MapGroup("/api/v1");
api.MapPost("/auth/login",async (LoginRequest request,IFleetStore store,ManualJwt jwt,CancellationToken ct)=>{
    if(string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrEmpty(request.Password) || request.Email.Length>254 || request.Password.Length>256) return Results.BadRequest();
    var user=await store.FindUser(request.Email.Trim(),ct);
    if(user is null || !PasswordHasher.Verify(request.Password,user.PasswordHash)) return Results.Unauthorized();
    return Results.Ok(new Session(jwt.Issue(user),user.Id.ToString(),user.Role));
});
api.MapGet("/auth/me",(ClaimsPrincipal user)=>Results.Ok(new {userId=user.FindFirstValue(ClaimTypes.NameIdentifier),role=user.FindFirstValue(ClaimTypes.Role)})).RequireAuthorization();
api.MapGet("/fleet/snapshot",async (ClaimsPrincipal user,IFleetStore store,CancellationToken ct)=>Results.Ok(await store.Snapshot(user.IsInRole("Admin"),ct))).RequireAuthorization();
api.MapGet("/vehicles/{id:guid}/telemetry",async (Guid id,IFleetStore store,CancellationToken ct)=>Results.Ok(await store.History(id,ct))).RequireAuthorization();
api.MapGet("/alerts",async (IFleetStore store,CancellationToken ct)=>Results.Ok((await store.Snapshot(true,ct)).Alerts)).RequireAuthorization(p=>p.RequireRole("Admin"));
api.MapPost("/telemetry",async (IngestRequest request,HttpRequest http,IFleetStore store,IHubContext<FleetHub> hub,CancellationToken ct)=>{
    var supplied=http.Headers["X-Device-Key"].ToString();
    if(!CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(supplied)),SHA256.HashData(Encoding.UTF8.GetBytes(deviceKey)))) return Results.Unauthorized();
    var result=await store.Ingest(request,ct);
    if(result.Status=="invalid") return Results.BadRequest(new {error=result.Status});
    if(result.Status=="unknown-device") return Results.NotFound();
    if(result.Status=="accepted") {
        // Invalidation only: no raw serial or admin payload on the shared channel.
        try { await hub.Clients.All.SendAsync("TelemetryUpdated",new {vehicleId=result.VehicleId},CancellationToken.None);
          if(result.AlertChanged) await hub.Clients.Group("admins").SendAsync("AlertsChanged",new {vehicleId=result.VehicleId},CancellationToken.None); }
        catch(Exception ex) { app.Logger.LogWarning(ex,"Telemetry persisted; realtime delivery failed"); }
    }
    return Results.Ok(result);
});
app.MapHub<FleetHub>("/hubs/fleet",o=>o.CloseOnAuthenticationExpiration=true).RequireAuthorization();
app.Run();
public partial class Program { }
