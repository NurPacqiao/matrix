using System.Security.Claims;
using Microsoft.IdentityModel.JsonWebTokens;

namespace OhtaniApi.Extensions;

public static class ClaimsPrincipalExtensions
{
    /// <summary>Our own User.Id. Every token we issue carries it, and only we can sign one.</summary>
    /// <remarks>
    /// Issued as "sub". JwtBearer renames that to NameIdentifier by default (MapInboundClaims),
    /// so both are checked and the lookup survives either setting.
    /// </remarks>
    public static int GetUserId(this ClaimsPrincipal principal) =>
        int.TryParse(
            principal.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? principal.FindFirstValue(ClaimTypes.NameIdentifier),
            out var id)
            ? id
            : throw new InvalidOperationException("The token has no usable user id.");
}
