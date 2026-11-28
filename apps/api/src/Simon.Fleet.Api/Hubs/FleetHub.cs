using Microsoft.AspNetCore.SignalR;
namespace Simon.Fleet.Api;
public sealed class FleetHub:Hub {
    public override async Task OnConnectedAsync() {
        if(Context.User?.IsInRole("Admin")==true) await Groups.AddToGroupAsync(Context.ConnectionId,"admins");
        await base.OnConnectedAsync();
    }
}
