package quorma.backend.auth;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jwt.JWTParser;
import java.text.ParseException;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.config.Customizer;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;

import quorma.backend.user.UserRepository;

/** Stateless JWT security: register, login, the service token keys, the public game text and the API docs are public. */
@Configuration
@EnableWebSecurity
@EnableConfigurationProperties({JwtProperties.class, AuthProperties.class, ServiceTokenProperties.class})
public class SecurityConfig {

    @Bean
    SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(c -> c.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers(HttpMethod.POST, "/auth/register", "/auth/login").permitAll()
                        .requestMatchers(HttpMethod.GET, "/auth/jwks.json").permitAll()
                        .requestMatchers(HttpMethod.POST, "/auth/service-token").hasRole("PLAYER")
                        // the only paths a service token opens (its scope), before the player-only rules below
                        .requestMatchers(HttpMethod.GET, "/collection").hasAnyAuthority("ROLE_PLAYER", "SCOPE_collection:read")
                        .requestMatchers(HttpMethod.GET, "/matches", "/matches/*", "/matches/*/games/*/replay")
                        .hasAnyAuthority("ROLE_PLAYER", "SCOPE_matches:read")
                        .requestMatchers(HttpMethod.GET, "/labels/**", "/glossary", "/ruleset", "/cards", "/news", "/news/*").permitAll()
                        .requestMatchers(HttpMethod.POST, "/contact").permitAll()
                        .requestMatchers("/api-docs/**", "/swagger-ui.html", "/swagger-ui/**", "/error").permitAll()
                        // an admin changes its own password too (a new admin gets one chosen by another admin)
                        .requestMatchers(HttpMethod.PUT, "/me/password").hasAnyRole("PLAYER", "ADMIN")
                        .requestMatchers("/decks/**").hasRole("PLAYER")
                        .requestMatchers("/packs/**", "/collection/**", "/wallet/**", "/me/**", "/users/**", "/avatars/**").hasRole("PLAYER")
                        .requestMatchers("/friends/**", "/blocks/**", "/trades/**").hasRole("PLAYER")
                        .requestMatchers("/challenges/**", "/rooms/**", "/matchmaking/**", "/ranked/**", "/matches/**").hasRole("PLAYER")
                        .requestMatchers("/v1/**", "/admin/**").hasRole("ADMIN")
                        // a role, not just a valid token: a service token has none, so it opens nothing else
                        .anyRequest().hasAnyRole("PLAYER", "ADMIN"))
                .oauth2ResourceServer(o -> o
                        .jwt(j -> j.jwtAuthenticationConverter(jwtAuthenticationConverter()))
                        .authenticationEntryPoint(SecurityErrorWriter.unauthorized())
                        .accessDeniedHandler(SecurityErrorWriter.forbidden()))
                .exceptionHandling(x -> x
                        .authenticationEntryPoint(SecurityErrorWriter.unauthorized())
                        .accessDeniedHandler(SecurityErrorWriter.forbidden()))
                .httpBasic(c -> c.disable())
                .formLogin(c -> c.disable());
        return http.build();
    }

    /** Browser calls from the web app: origins come from {@code cors.allowed-origins} (comma separated). */
    @Bean
    CorsConfigurationSource corsConfigurationSource(@Value("${cors.allowed-origins}") List<String> origins) {
        CorsConfiguration cfg = new CorsConfiguration();
        cfg.setAllowedOrigins(origins);
        cfg.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cfg.setAllowedHeaders(List.of("Authorization", "Content-Type", "Idempotency-Key", "If-None-Match"));
        cfg.setExposedHeaders(List.of("ETag"));
        cfg.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", cfg);
        return source;
    }

    /**
     * Two kinds of token: login tokens (HS256, checked against the account's token version) and service tokens
     * (ES256, {@link ServiceTokenService}). The header's algorithm picks the decoder; each refuses the other kind.
     */
    @Bean
    JwtDecoder jwtDecoder(JwtProperties props, UserRepository users, ServiceTokenService serviceTokens) {
        NimbusJwtDecoder login = JwtService.decoder(props);
        login.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefault(), new TokenVersionValidator(users)));
        JwtDecoder service = serviceTokens.decoder();
        return token -> isServiceToken(token) ? service.decode(token) : login.decode(token);
    }

    private static boolean isServiceToken(String token) {
        try {
            return JWSAlgorithm.ES256.equals(JWTParser.parse(token).getHeader().getAlgorithm());
        } catch (ParseException | RuntimeException e) {
            return false; // the login decoder refuses it with the usual 401
        }
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    private JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter((Jwt jwt) -> {
            List<String> audience = jwt.getAudience();
            if (audience != null && !audience.isEmpty()) {
                // a service token: its scopes only, never a role
                String scope = jwt.getClaimAsString("scope");
                return scope == null ? List.<GrantedAuthority>of() : Arrays.stream(scope.split(" "))
                        .filter(s -> !s.isBlank()).<GrantedAuthority>map(s -> new SimpleGrantedAuthority("SCOPE_" + s)).toList();
            }
            String role = jwt.getClaimAsString("role");
            return role == null
                    ? List.<GrantedAuthority>of()
                    : List.<GrantedAuthority>of(new SimpleGrantedAuthority("ROLE_" + role));
        });
        return converter;
    }
}
