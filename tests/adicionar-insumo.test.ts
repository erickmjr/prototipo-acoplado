import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";
import { handler } from "../src/handlers/adicionar-insumo.js";

// Simulação do driver do banco. São duas coleções, e cada uma precisa ser
// interceptada separadamente para que a regra de negócio do handler possa
// ser exercitada.
const { colecoes } = vi.hoisted(() => ({
  colecoes: {
    restaurantes: {
      findOne: vi.fn(),
      insertOne: vi.fn(),
      replaceOne: vi.fn()
    },
    insumos: { findOne: vi.fn(), insertOne: vi.fn(), replaceOne: vi.fn() }
  }
}));

vi.mock("mongodb", () => ({
  MongoClient: class {
    db() {
      return {
        collection: (nome: string) =>
          colecoes[nome as keyof typeof colecoes]
      };
    }
  }
}));

function reiniciarColecoes() {
  for (const colecao of Object.values(colecoes)) {
    colecao.findOne.mockReset().mockResolvedValue(null);
    colecao.insertOne.mockReset().mockResolvedValue({});
    colecao.replaceOne.mockReset().mockResolvedValue({});
  }
}

const restauranteAtivo = { id: "r-1", nome: "Cantina do Porto", status: "ATIVO" };

beforeEach(() => {
  reiniciarColecoes();
  colecoes.restaurantes.findOne.mockResolvedValue(restauranteAtivo);
});

function evento(corpo: unknown, id: string | null = "r-1"): APIGatewayProxyEvent {
  return {
    pathParameters: id ? { id } : null,
    body: JSON.stringify(corpo)
  } as unknown as APIGatewayProxyEvent;
}

const valido = {
  nome: "Farinha de trigo",
  unidade: "KG",
  quantidade: 25,
  precoUnitarioCentavos: 480,
  estoqueMinimo: 10
};

describe("adicionar insumo", () => {
  it("cria o insumo quando os dados são válidos", async () => {
    const resposta = await handler(evento(valido));
    const corpo = JSON.parse(resposta.body);

    expect(resposta.statusCode).toBe(201);
    expect(corpo.nome).toBe("Farinha de trigo");
    expect(corpo.restauranteId).toBe("r-1");
    expect(corpo.valorTotalCentavos).toBe(12000);
    expect(corpo.abaixoDoMinimo).toBe(false);
  });

  it("marca o insumo como abaixo do mínimo quando a quantidade é menor", async () => {
    const resposta = await handler(
      evento({ ...valido, quantidade: 5, estoqueMinimo: 10 })
    );

    expect(JSON.parse(resposta.body).abaixoDoMinimo).toBe(true);
  });

  it("recusa unidade fora do conjunto permitido", async () => {
    const resposta = await handler(evento({ ...valido, unidade: "CAIXA" }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("UNIDADE_INVALIDA");
  });

  it("recusa quantidade negativa", async () => {
    const resposta = await handler(evento({ ...valido, quantidade: -1 }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("QUANTIDADE_INVALIDA");
  });

  it("recusa quantidade fracionada para unidade UN", async () => {
    const resposta = await handler(
      evento({ ...valido, unidade: "UN", quantidade: 2.5 })
    );

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("QUANTIDADE_INVALIDA");
  });

  it("recusa preço unitário igual a zero", async () => {
    const resposta = await handler(
      evento({ ...valido, precoUnitarioCentavos: 0 })
    );

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("PRECO_INVALIDO");
  });

  it("recusa estoque mínimo negativo", async () => {
    const resposta = await handler(evento({ ...valido, estoqueMinimo: -5 }));

    expect(resposta.statusCode).toBe(422);
    expect(JSON.parse(resposta.body).codigo).toBe("ESTOQUE_MINIMO_INVALIDO");
  });

  it("recusa insumo para restaurante inexistente", async () => {
    colecoes.restaurantes.findOne.mockResolvedValue(null);

    const resposta = await handler(evento(valido));

    expect(resposta.statusCode).toBe(404);
    expect(JSON.parse(resposta.body).codigo).toBe("RESTAURANTE_NAO_ENCONTRADO");
  });

  it("recusa insumo para restaurante inativo", async () => {
    colecoes.restaurantes.findOne.mockResolvedValue({
      ...restauranteAtivo,
      status: "INATIVO"
    });

    const resposta = await handler(evento(valido));

    expect(resposta.statusCode).toBe(409);
    expect(JSON.parse(resposta.body).codigo).toBe("RESTAURANTE_INATIVO");
  });
});
