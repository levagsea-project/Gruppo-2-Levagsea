"""The player's own data, read from the backend with the player's service token: their matches (turn by turn, from
the replay) and their cards. The token comes with each request (`Authorization: Bearer`) from whatever client the
player uses: the site, the chat page or an MCP client. Nothing is stored beyond a short cache of one replay."""
