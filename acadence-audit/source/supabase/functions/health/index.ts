Deno.serve(async (_req: Request) => {
  return new Response(
    JSON.stringify({
      success: true,
      service: "ACADENCE API",
    }),
    {
      headers: {
        "Content-Type": "application/json",
      },
    },
  );
});