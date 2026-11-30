using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
using Simon.Fleet.Infrastructure;
using Simon.Fleet.Api;
using System.Text;
var builder=WebApplication.CreateBuilder(args);
var config=builder.Configuration;
// The hub accepts access_token in the query string (WebSocket limitation). Request logging prints the full URL, so the token would reach the logs: keep that category at Warning.
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics",LogLevel.Warning);
var secret=config["Security:JwtSecret"] ?? throw new InvalidOperationException("Security:JwtSecret required");
if(Encoding.UTF8.GetByteCount(secret)<32) throw new InvalidOperationException("JWT secret must have at least 32 bytes");
var deviceKey=config["Security:DeviceKey"] ?? throw new InvalidOperationException("Security:DeviceKey required");
if(deviceKey.Length<16) throw new InvalidOperationException("Device key too short");
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(new ManualJwt(secret,TimeProvider.System));
builder.Services.AddSingleton<IFuelPrediction,FuelPrediction>();
builder.Services.AddDbContext<FleetDb>(o=>o.UseNpgsql(config.GetConnectionString("Fleet") ?? throw new InvalidOperationException("ConnectionStrings:Fleet required")));
builder.Services.AddScoped<FleetQueries>();
builder.Services.AddScoped<IFleetQueries>(sp=>sp.GetRequiredService<FleetQueries>());
builder.Services.AddScoped<IUserStore>(sp=>sp.GetRequiredService<FleetQueries>());
builder.Services.AddScoped<IIngestionGateway,IngestionGateway>();
builder.Services.AddScoped<TelemetryIngestionService>();
builder.Services.AddScoped<FleetQueryService>();
builder.Services.AddScoped<IIncidentStore,IncidentStore>();
builder.Services.AddScoped<IPushSubscriptionStore,PushSubscriptionStore>();
builder.Services.AddScoped<PushSubscriptionService>();
builder.Services.AddHttpClient<IPushNotificationSender,ExpoPushNotificationSender>((sp,client)=>{
    client.BaseAddress=new Uri("https://exp.host/--/api/v2/");
    client.Timeout=TimeSpan.FromSeconds(8);
    var accessToken=sp.GetRequiredService<IConfiguration>()["Push:ExpoAccessToken"];
    if(!string.IsNullOrWhiteSpace(accessToken)) client.DefaultRequestHeaders.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",accessToken);
});
builder.Services.AddScoped<SimulationService>();
builder.Services.AddAuthentication("ManualJwt").AddScheme<AuthenticationSchemeOptions,JwtHandler>("ManualJwt",_=>{});
builder.Services.AddAuthorization();
builder.Services.AddSignalR(o=>o.MaximumReceiveMessageSize=1024); // clients never send hub messages
builder.Services.AddScoped<FleetNotifier>();
builder.Services.AddCors(o=>o.AddDefaultPolicy(p=>p.WithOrigins(config["Cors:Origin"] ?? "http://localhost:3000").AllowAnyHeader().AllowAnyMethod().AllowCredentials()));
builder.Services.AddProblemDetails();
builder.Services.AddLoginRateLimiting(config);
var app=builder.Build();
// Malformed requests (unparseable query values, invalid JSON) are client errors: keep their 4xx instead of the generic 500.
app.UseExceptionHandler(new ExceptionHandlerOptions { StatusCodeSelector = ex => ex is BadHttpRequestException bad ? bad.StatusCode : StatusCodes.Status500InternalServerError });
app.UseCors(); app.UseRateLimiter(); app.UseAuthentication(); app.UseAuthorization();
// Migrations + demo seed only in Development with Demo:Enabled. A DB created by the old EnsureCreated bootstrap must be recreated (see SETUP.md).
if(app.Environment.IsDevelopment() && config.GetValue<bool>("Demo:Enabled")) {
    using var scope=app.Services.CreateScope();
    await DemoSeeder.MigrateAndSeed(scope.ServiceProvider.GetRequiredService<FleetDb>(),
        config["Demo:AdminPassword"] ?? throw new InvalidOperationException("Demo password required"),
        config["Demo:OperatorPassword"] ?? throw new InvalidOperationException("Demo password required"),
        config["Demo:SuperAdminPassword"]);
}
app.MapGet("/health",async (FleetDb db,CancellationToken ct)=>await db.Database.CanConnectAsync(ct)?Results.Ok(new {status="ok"}):Results.StatusCode(503));
app.MapFleetApi(deviceKey);
app.MapPushEndpoints();
if(config.GetValue<bool>("Simulation:Enabled")) app.MapSimulationApi();
app.MapHub<FleetHub>(FleetHub.Path,o=>o.CloseOnAuthenticationExpiration=true).RequireAuthorization();
app.Run();
public partial class Program { }
