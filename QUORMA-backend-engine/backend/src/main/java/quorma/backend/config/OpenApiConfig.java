package quorma.backend.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** OpenAPI metadata. Every endpoint requires a Bearer JWT unless it opts out with {@code @SecurityRequirements}. */
@Configuration
public class OpenApiConfig {

    private static final String BEARER = "bearerAuth";

    /** The version is the project version (the root pom), "dev" when run without a Maven build (from an IDE). */
    @Bean
    OpenAPI openApi(ObjectProvider<BuildProperties> build) {
        BuildProperties info = build.getIfAvailable();
        return new OpenAPI()
                .info(new Info()
                        .title("QUORMA Backend API")
                        .version(info == null ? "dev" : info.getVersion())
                        .description("QUORMA game management API. Locally it answers at `http://localhost:8080` "
                                + "(`docker compose up`). In production every path is under `/api` on the domain of "
                                + "the site, which strips the prefix: `/api/decks` reaches `/decks`. Errors carry a "
                                + "`code`, a label of `data/labels`, never text for the player."))
                .components(new Components().addSecuritySchemes(BEARER,
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList(BEARER));
    }

    /** A secured operation that documents no client error gets the two the security layer can return. */
    @Bean
    OpenApiCustomizer authErrors() {
        return openApi -> openApi.getPaths().values().forEach(path -> path.readOperations().forEach(op -> {
            boolean isPublic = op.getSecurity() != null && op.getSecurity().isEmpty();
            boolean hasClientError = op.getResponses() != null
                    && op.getResponses().keySet().stream().anyMatch(code -> code.startsWith("4"));
            if (!isPublic && !hasClientError) {
                op.getResponses().addApiResponse("401", new ApiResponse().description("Missing, invalid, expired or revoked token. Body `code`: auth.unauthorized"));
                op.getResponses().addApiResponse("403", new ApiResponse().description("The role of the account cannot use this endpoint. Body `code`: auth.forbidden"));
            }
        }));
    }
}
