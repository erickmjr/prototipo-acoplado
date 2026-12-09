import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";
import { handler } from "../src/handlers/editar-restaurante.js";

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

const existente = {
  id: "r-1",
  nome: "Cantina do Porto",
  cnpj: "12345678000195",
  email: "contato@cantinadoporto.com.br",
  telefone: "75988881234",
  status: "ATIVO"
};

beforeEach(() => {
  reiniciarColecao();
  colecao.findOne.mockResolvedValue(existente);
});

function evento(corpo: unknown, id: string | null = "r-1"): APIGatewayProxyEvent {
  return {
    pathParameters: id ? { id } : null,
    body: JSON.stringify(corpo)
  } as unknown as APIGatewayProxyEvent;
}

describe("editar restaurante", () => {
  it("atualiza o nome quando os dados são válidos", async () => {
    const resposta = await handler(evento({ nome: "Cantina do Porto Novo" }));
    const corpo = JSON.parse(resposta.body);

    expect(resposta.statusCode).toBe(200);
    expect(corpo.nome).toBe("Cantina do Porto Novo");
    expect(corpo.atualizadoEm).toBeTruthy();
  });

  it("recusa alteração de CNPJ", async () => {
    const resposta = await handler(evento({ cnpj: "99999999000199" }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("CNPJ_NAO_EDITAVEL");
  });

  it("recusa edição de restaurante inativo", async () => {
    colecao.findOne.mockResolvedValue({ ...existente, status: "INATIVO" });

    const resposta = await handler(evento({ nome: "Qualquer Nome" }));

    expect(resposta.statusCode).toBe(409);
    expect(JSON.parse(resposta.body).codigo).toBe("RESTAURANTE_INATIVO");
  });

  it("devolve 404 quando o restaurante não existe", async () => {
    colecao.findOne.mockResolvedValue(null);

    const resposta = await handler(evento({ nome: "Qualquer Nome" }));

    expect(resposta.statusCode).toBe(404);
    expect(JSON.parse(resposta.body).codigo).toBe("RESTAURANTE_NAO_ENCONTRADO");
  });

  it("recusa nome inválido na edição", async () => {
    const resposta = await handler(evento({ nome: "Ab" }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("NOME_INVALIDO");
  });

  it("recusa e-mail inválido na edição", async () => {
    const resposta = await handler(evento({ email: "invalido" }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("EMAIL_INVALIDO");
  });

  it("recusa telefone inválido na edição", async () => {
    const resposta = await handler(evento({ telefone: "123" }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("TELEFONE_INVALIDO");
  });

  it("recusa requisição sem campos editáveis", async () => {
    const resposta = await handler(evento({ campoDesconhecido: 1 }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("NENHUMA_ALTERACAO");
  });
});
