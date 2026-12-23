---
title: "Robinhood MCP Server: Dedicated Account, OAuth, Approvals"
description: "How Robinhood's MCP server for AI agents works: the dedicated account, OAuth, and what Robinhood says about trades without per-trade approval."
date: 2026-12-18
tags: [mcp, ai-agents, brokers, robinhood]
tools: [robinhood-trading-mcp]
draft: false
---

> **Not financial advice.** This article explains a product and its published documentation for information only. It is not a recommendation to buy, sell or trade any asset, or to use any particular service or AI agent.

On December 3, Robinhood published an engineering post, "The Day We Let Agents Trade", describing the gateway behind its **Robinhood MCP server**: the service that lets an outside AI agent, such as one running in Claude, connect to a Robinhood account and place orders. If you are weighing Robinhood agentic trading, the details that matter are not the headline. They are which account the agent can touch, how it signs in, and where a human sits in the loop.

This piece sticks to what Robinhood itself has published, plus what our own directory listing shows. We have not tested the service with a funded account, and nothing here is a review of how well it trades.

## What the gateway is

Robinhood calls it the agent-gateway. In its words, it is "an MCP server for third-party agents", written in Go with the official MCP Go SDK. MCP, the Model Context Protocol, is the open standard that lets an AI client call tools on an outside service. Robinhood's support page for the server groups its tools into account and portfolio tools, watchlists, market data, equities, options and crypto, and says more tools will be added. The engineering post lists the launch tools as quotes, positions, order placement, watchlists, market scanners and historical price data.

Robinhood is explicit about what it does not do. The engineering post says that while "Robinhood does not control, supervise, recommend or monitor the agents themselves", it is building controls into the platform to process automated trading securely. The agent is yours, and so is the responsibility for it.

Robinhood also says why it built a dedicated gateway. It describes traders "typing plain-text credentials into unofficial 'MCP servers,'" granting agents unrestricted account access and relying on "soft controls like prompt engineering". The official server is its answer to that.

## The dedicated account

The central design choice is separation. Robinhood says a customer "creates a dedicated agentic brokerage account and connects to it with our OAuth flow to conduct trades". Its support page calls the same thing an MCP account, and says:

- you open it during the connection flow: when you authenticate your agent, you are prompted to open the account;
- you need a primary individual investing account in good standing first;
- the agent can only trade with funds you deposit into that account, which Robinhood says gives you control over how much capital it can use and lets you track its profit and loss separately.

The engineering post adds the permission split. Agents have write access only to the dedicated account and read access to the user's other accounts. The support page is consistent: it lists read access to all your Robinhood accounts, including account numbers, plus positions, balances and transaction history, and states that the agent "can only place trades in your Robinhood Agentic account".

Robinhood also says it drew a line around what an agent may do. Funding the account, moving it between cash and margin, and changing options eligibility can currently only be done by the user in the Robinhood app. On every write call, such as placing or cancelling an order, the gateway runs a live authorization check, and Robinhood says it does not cache the result.

In practice, this means connecting an agent gives it a read view across your Robinhood accounts but a trading view of one account only. Read access to everything is worth knowing before you connect.

## OAuth: how the agent signs in

Robinhood describes standard MCP authorization. A request that arrives without an access token gets an HTTP 401, and clients that implement MCP authorization use the discovery metadata to start the OAuth flow. The gateway checks the token's signature and expiry and that it was issued to an OAuth client registered for agent access. A valid token without the needed scope gets a 403 that names the scope.

The connection is approved through Robinhood's own authorization flow, and Robinhood says the agent's access can be revoked in settings, which we come back to below. Our listing describes the flow as OAuth with PKCE.

### Connecting Claude

Robinhood's support page gives these steps for Claude:

- **Claude Code:** run `claude mcp add robinhood-trading --transport http https://agent.robinhood.com/mcp/trading`, enter `/mcp`, select `robinhood-trading` and authenticate.
- **Claude Desktop:** go to Settings, then Connectors, then Add custom connector, and add the MCP link `https://agent.robinhood.com/mcp/trading`.

The page also lists the same link for Codex, Codex CLI, Cursor and other platforms, while ChatGPT, Grok and Muse are listed under connectors instead. Check Robinhood's page for the current steps before you follow any of this, because clients change their menus.

## The disclosure you should read first

Robinhood's engineering post mentions that features like trade approvals "will also rely on this dedicated path to enforce custom logic". It does not say when or how approvals apply to an external agent. What it does publish, in the disclosures at the bottom of that post, is this, quoted exactly:

> "Agents connected via external MCP clients can run continuously in the background. Once authorized, an agent may automatically place, modify, or cancel trades in your account without per-trade approval—including while you're asleep, away from your device, or not monitoring the market. You are solely responsible for configuring, monitoring, and bounding your external agent's behavior, including during volatile markets; agents will act according to your configuration and permissions, and Robinhood does not guarantee agent performance in any market condition. Automated trading carries the same risk of loss as manual trading. You can revoke an agent's access in settings at any time, though positions or orders already placed will not be automatically reversed."

Robinhood's support page says something similar in plainer terms: before your agent takes action, you can review what it is about to do, but "if you've asked your agent to take action without asking your approval, it can place trades without your confirmation".

Two things follow. First, an approval step is not guaranteed by the platform. Whether you are asked before each order depends on how you have set up the agent and its client. Second, revoking access stops the agent from acting later. It does not undo what is already placed.

## Controls Robinhood says it runs on its side

Robinhood describes several platform-level controls in the engineering post:

- **Labelled orders.** The gateway marks agent orders so downstream systems can tell them apart, and the Robinhood app visually separates trades a customer placed from those initiated by the gateway.
- **Rate limits.** Limits are applied per tool and per user, with different costs for different operations: modifying an order costs more than reading a quote.
- **Kill switches and a denylist.** Robinhood says it can disable agentic trading, or a specific misbehaving integration, without shutting down all trading, and that people can still use the Robinhood apps while agents are disabled.

These protect Robinhood's systems and its customers' flow. They are not a substitute for the limits you set on your own agent.

## What our listing shows

We list this server as [Robinhood Trading MCP (official)](/tools/robinhood-trading-mcp/). As of the listing's last check on December 23, 2026, the page shows:

- **Official:** published by the vendor of the product it connects to.
- **Verified:** the homepage, the documentation and the remote MCP endpoint all responded in that check. That is a reachability check, not a safety or quality rating.
- **What it is:** Robinhood's hosted MCP for external agents, listed with a remote endpoint at `https://agent.robinhood.com/mcp/trading`. There is no public code repository, and the license is shown as Proprietary / ToS.
- **Requirements:** a Robinhood individual investing account.
- **Details we recorded:** OAuth (PKCE); trading only in a dedicated MCP account; market, limit and stop orders with no multi-leg orders. The pricing block these details sit in carries a December 9, 2026 check date, so confirm them on Robinhood's pages.
- **Warning label:** "Can place live trades — use paper mode or scoped keys".
- **Security scan:** no issues found on November 10, 2026, which the page itself says is not a guarantee.

Our listing does not tell you how the server behaves with your particular agent, and it is not an endorsement.

## A checklist before you connect

None of this is a reason to connect or to stay away. It is a list of questions, drawn from what Robinhood and our listing say.

1. **Permissions.** Read what the agent will see: Robinhood says read access covers all your accounts, including account numbers. Decide whether you are comfortable giving that to your AI client and its provider. Robinhood's disclosures also say you assume the risk of "any use of your data by third-party AI providers".
2. **Approval.** Do not assume each order will be confirmed. Robinhood says an agent can place trades without per-trade approval once authorized. If you want confirmation, set it up in your AI client, and test that it actually blocks an order before you rely on it.
3. **Start small.** We found no paper-trading mode described for this server in Robinhood's sources. The agent can only trade with what you deposit in the dedicated account, so the amount you fund is the main limit on its capital. Robinhood's disclosures say agentic trading carries a risk of loss, including of your entire investment, so size it accordingly.
4. **Write the agent's rules down.** Robinhood says you are solely responsible for configuring and bounding the agent. Keep the instructions short and specific, and keep a copy.
5. **Know how to revoke.** Robinhood says you can revoke an agent's access in settings at any time. Find that screen before you need it, and remember that open orders and positions are not reversed automatically.
6. **Keep logs.** Review the account activity in the Robinhood app, where agent trades are labelled, and keep your AI client's own record of tool calls so you can compare the two.
7. **Re-check the details.** Terms, tools and controls are changing: Robinhood says it is adding tools. Re-read its support page and disclosures when something changes.

## Related reading

- [Robinhood Trading MCP (official)](/tools/robinhood-trading-mcp/): our full listing.
- [Broker trading MCP servers compared](/compare/broker-trading-mcp-servers/): how permissions differ across brokers.
- [Brokers are opening accounts to AI agents](/blog/brokers-ai-agents-mcp-permissions/): what each broker's launch lets an agent do.
- [OCC's AI agent risk tiers for trading agents](/blog/occ-ai-agent-risk-tiers-trading-agents/): a way to think about how much autonomy to give.

## Sources

- Robinhood Engineering, "The Day We Let Agents Trade," December 3, 2026: https://robinhood.com/us/en/careers/tech-blog/the-day-we-let-agents-trade/
- Robinhood Help Center, "Onboarding an external agent": https://robinhood.com/us/en/support/articles/onboarding-an-external-agent/
- TradingAIHub listing, Robinhood Trading MCP (official): https://tradingaihub.com/tools/robinhood-trading-mcp/
