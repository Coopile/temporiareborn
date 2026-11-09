using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Roblox.Dto.Users;
using Roblox.Exceptions;
using Roblox.Models.Users;

namespace Roblox.Website.Controllers;

public class UpdateMembershipRequest
{
    public MembershipType membershipType { get; set; }
}

[ApiController]
[Route("/apisite/membership/v1")]
public class MembershipControllerV1 : ControllerBase
{
    private async Task<dynamic> GetMembership(long userId)
    {
        var existing = await services.users.GetUserMembership(userId);
        var membershipType = existing?.membershipType ?? MembershipType.None;
        var metadata = MembershipMetadata.GetMetadata(membershipType);
        return new
        {
            membershipType = (int)membershipType,
            displayName = metadata.displayName,
            dailyRobux = metadata.dailyRobux,
            updatedAt = existing?.updatedAt,
        };
    }

    [HttpGet("current")]
    public async Task<dynamic> GetCurrentMembership()
    {
        return await GetMembership(safeUserSession.userId);
    }

    [HttpPost("current")]
    public async Task<dynamic> SetCurrentMembership([Required, FromBody] UpdateMembershipRequest request)
    {
        if (!Enum.IsDefined(request.membershipType))
            throw new BadRequestException(0, "Invalid membership type.");

        await services.users.InsertOrUpdateMembership(safeUserSession.userId, request.membershipType);
        return await GetMembership(safeUserSession.userId);
    }
}
