# Configure and inspect an MDK application

To check a proposed configuration before writing files, pass it to
[configureProject](configure.ts). The `foundationConfig` example selects the
foundation domain, a skills directory and matching references. The parser
checks the configuration's shape. Project setup also checks whether the chosen
bundle contains the requested domain.

Once the matching SDK artifacts are installed, call
[initializeFoundationProject](initialize.ts) with the application directory
and the generated bundle directory. The function writes the project's config,
lock file and selected guidance. Call it when you intend to set up the app.
To preview the changes first, pass `--dry-run` when invoking the underlying
`runCommand` API.

To check the installed project later, call `inspectProject(projectDirectory, asOf)`.
It runs the offline doctor for the date you supply. Read its exit code and
diagnostics to see which checks passed and what needs attention.

Run these tools in Node. For the equivalent commands and a guide to the files
they create, see the [MDK CLI guide](../../docs/guides/MDK_CLI.md).
