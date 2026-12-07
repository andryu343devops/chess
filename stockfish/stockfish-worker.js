const origFetch = self.fetch.bind(self);

self.fetch = async (input, init) => {
  const response = await origFetch(input, init);
  const url =
    typeof input === 'string'
      ? input
      : input instanceof Request
        ? input.url
        : String(input);

  if (url.includes('.wasm')) {
    const headers = new Headers(response.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  return response;
};

importScripts('./stockfish-19-lite-single.js');
