// Vitest-only entry point; Deno Edge source has a separate runtime/type boundary.
// The Vitest alias resolves this declaration to the real handler, not a stub.
declare module '@edge-test/send-email' {
  export function handleSendEmail(request: Request): Promise<Response>
}

declare module '@edge-test/morning-digest' {}
declare module '@edge-test/push-send' {}
