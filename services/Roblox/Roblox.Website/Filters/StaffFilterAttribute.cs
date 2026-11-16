using Microsoft.AspNetCore.Mvc.Filters;
using Roblox.Models.Sessions;
using Roblox.Models.Staff;
using Roblox.Services;
using ServiceProvider = Roblox.Services.ServiceProvider;

namespace Roblox.Website.Filters;

public class StaffFilter : ActionFilterAttribute, IAsyncActionFilter
{
    private static List<long> ownerUserId { get; set; } = new List<long>();
    // Accounts explicitly revoked from staff access; database permission rows cannot override this.
    private static readonly HashSet<long> blockedStaffUserIds = new() { 12, 16 };

    public static void Configure(List<long> newOwnerUserId)
    {
        ownerUserId = newOwnerUserId;
        Console.WriteLine("[info] owner = {0}",ownerUserId);
    }

    public static async Task<IEnumerable<long>> GetStaff()
    {
        using var us = ServiceProvider.GetOrCreate<UsersService>();
        var allStaff = await us.GetAllStaff();
        var list = new List<long>();
        foreach (var staff in allStaff)
        {
            if (!blockedStaffUserIds.Contains(staff.userId)) list.Add(staff.userId);
        }
        
        foreach (var owner in ownerUserId)
        {
            if (!blockedStaffUserIds.Contains(owner)) list.Add(owner);
        }

        return list;
    }

    public static bool IsOwner(long userId)
    {
        return !blockedStaffUserIds.Contains(userId) && ownerUserId.Contains(userId);
    }
    
    public static async Task<bool> IsStaff(long userId)
    {
        return IsOwner(userId) || (await GetPermissions(userId)).Any();
    }

    public static async Task<IEnumerable<Access>> GetPermissions(long userId)
    {
        if (blockedStaffUserIds.Contains(userId)) return Array.Empty<Access>();
        using var us = ServiceProvider.GetOrCreate<UsersService>();
        return (await us.GetStaffPermissions(userId)).Select(c => c.permission);
    }

    private Access permission { get; set; }
    public StaffFilter(Access requiredPermission)
    {
        permission = requiredPermission;
    }

    private static bool userInfoIsBlocked(HttpContext ctx)
    {
        var session = (UserSession?)ctx.Items[".ROBLOSECURITY"];
        return session != null && blockedStaffUserIds.Contains(session.userId);
    }

    private async Task OnFail(HttpContext ctx)
    {
        ctx.Response.StatusCode = 403;
        await ctx.Response.WriteAsJsonAsync(new
        {
            errors = new List<dynamic>()
            {
                new
                {
                    message = "Forbidden",
                    code = 0,
                }
            }
        });
    }
    
    public override async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        // TODO: better error?
        if (userInfoIsBlocked(context.HttpContext))
        {
            await OnFail(context.HttpContext);
            return;
        }

        if (!Enum.IsDefined(permission))
        {
            await OnFail(context.HttpContext);
            return;
        }
        
        var userInfo = (UserSession?) context.HttpContext.Items[".ROBLOSECURITY"];
        if (userInfo == null)
        {
            await OnFail(context.HttpContext);
            return;
        }

        if (IsOwner(userInfo.userId))
        {
            await next();
            return;
        }

        using var us = ServiceProvider.GetOrCreate<UsersService>();
        var permissions = await us.GetStaffPermissions(userInfo.userId);

        var hasRequiredPermission = permissions.Select(c => c.permission).Contains(permission);
        if (!hasRequiredPermission)
        {
            await OnFail(context.HttpContext);
            return;
        }
        Console.WriteLine("[info] admin authorized user {0} for {1}", userInfo.userId, permission);
        await next();
    }
}