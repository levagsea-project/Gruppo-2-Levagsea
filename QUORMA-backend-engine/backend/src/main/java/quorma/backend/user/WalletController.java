package quorma.backend.user;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.reward.RewardService;

@RestController
@RequestMapping("/wallet")
@Tag(name = "Wallet", description = "The credits a player holds. Players only: admins hold no credits and do not play.")
public class WalletController {

    private final UserRepository users;
    private final RewardService rewards;

    public WalletController(UserRepository users, RewardService rewards) {
        this.users = users;
        this.rewards = rewards;
    }

    @GetMapping
    @Operation(operationId = "getWallet", summary = "My credit balance",
            description = "The current balance, and what the next ranked series would pay (`nextSeriesReward`). Credits move only by a registration bonus, a pack purchase, a trade, a match reward, a first-win bonus or an adjustment; a pack purchase also returns the balance it leaves (`creditsAfter`).")
    @ApiResponse(responseCode = "200", description = "The balance and the reward of the next ranked series")
    public WalletResponse get(@AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getSubject());
        User user = users.findById(userId)
                .orElseThrow(() -> new IllegalStateException("user " + userId + " from a valid JWT not found"));
        return new WalletResponse(user.getCredits(), rewards.nextSeriesReward(userId));
    }
}
