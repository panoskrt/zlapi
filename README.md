# zlAPI Web

A React progressive web app and ASP.NET Core backend-for-frontend for planning
and assessing hiking trips in the Greek mountains. Its guidance is advisory and
does not replace official forecasts or emergency services.

The implementation plan, architecture, API contracts, task dependencies, and
acceptance criteria are maintained in [PLAN.md](./PLAN.md).

## Development

Use the Makefile as the canonical interface. Run `make help` to list the
available commands. Targets not implemented yet print their planned task ID.

The project is non-commercial. Upstream data sources require attribution; the
browser communicates only with the same-origin BFF.
