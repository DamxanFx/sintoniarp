// Consulta el estado real del servidor con el protocolo de consulta de SA-MP (UDP).
import dgram from "node:dgram";

const HOST = "162.35.51.99";
const PORT = 7002;

function consultar(host, port, ms = 3000) {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket("udp4");
    const pkt = Buffer.alloc(11);
    pkt.write("SAMP", 0, "ascii");
    host.split(".").forEach((n, i) => pkt.writeUInt8(Number(n), 4 + i));
    pkt.writeUInt16LE(port, 8);
    pkt.write("i", 10, "ascii");
    const fin = (err, data) => {
      clearTimeout(t);
      sock.close();
      err ? reject(err) : resolve(data);
    };
    const t = setTimeout(() => fin(new Error("sin respuesta")), ms);
    sock.on("error", fin);
    sock.on("message", (m) => {
      if (m.length < 16 || m.toString("ascii", 0, 4) !== "SAMP" || m[10] !== 0x69) return;
      fin(null, { jugadores: m.readUInt16LE(12), maximo: m.readUInt16LE(14) });
    });
    sock.send(pkt, port, host, (e) => e && fin(e));
  });
}

export default async () => {
  let body;
  try {
    body = { online: true, ...(await consultar(HOST, PORT)) };
  } catch {
    body = { online: false };
  }
  body.actualizado = new Date().toISOString();
  console.log("estado", JSON.stringify(body));
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=30" } });
};

export const config = { path: "/api/status" };
