import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";
import { handler } from "../src/handlers/buscar-restaurante.js";

// Simulação do driver do banco. Como a regra de negócio vive dentro do
// handler, não há como exercitá-la sem antes interceptar a coleção do
// MongoDB: toda verificação de validação depende desta montagem.
const { colecao } = vi.hoisted(() => ({
  colecao: {
    findOne: vi.fn(),
    insertOne: vi.fn(),
    replaceOne: vi.fn()
  }
}));

vi.mock("mongodb", () => ({
  MongoClient: class {
    db() {
      return { collection: () => colecao };
    }
  }
}));

function reiniciarColecao() {
  colecao.findOne.mockReset().mockResolvedValue(null);
  colecao.insertOne.mockReset().mockResolvedValue({});
  colecao.replaceOne.mockReset().mockResolvedValue({});
}

beforeEach(() => {
  reiniciarColecao();
});

function evento(id?: string): APIGatewayProxyEvent {
  return { pathParameters: id ? { id } : null } as unknown as APIGatewayProxyEvent;
}

describe("buscar restaurante", () => {
  it("devolve o restaurante quando ele existe", async () => {
    colecao.findOne.mockResolvedValue({
      id: "r-1",
      nome: "Cantina do Porto",
      status: "ATIVO"
    });

    const resposta = await handler(evento("r-1"));

    expect(resposta.statusCode).toBe(200);
    expect(JSON.parse(resposta.body).nome).toBe("Cantina do Porto");
  });

  it("devolve 404 quando o restaurante não existe", async () => {
    colecao.findOne.mockResolvedValue(null);

    const resposta = await handler(evento("inexistente"));

    expect(resposta.statusCode).toBe(404);
    expect(JSON.parse(resposta.body).codigo).toBe("RESTAURANTE_NAO_ENCONTRADO");
  });

  it("recusa requisição sem identificador", async () => {
    const resposta = await handler(evento());

    expect(resposta.statusCode).toBe(400);
    expect(JSON.parse(resposta.body).codigo).toBe("REQUISICAO_INVALIDA");
  });
});
