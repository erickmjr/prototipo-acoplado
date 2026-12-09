import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { MongoClient } from "mongodb";

const cliente = new MongoClient(
  process.env.MONGODB_URI ?? "mongodb://localhost:27017"
);
const colecao = cliente
  .db(process.env.MONGODB_DB ?? "crm")
  .collection(process.env.COLECAO_INSUMOS ?? "insumos");

export const handler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  const insumoId = event.pathParameters?.insumoId;

  if (!insumoId) {
    return {
      statusCode: 400,
      body: JSON.stringify({
        codigo: "REQUISICAO_INVALIDA",
        mensagem: "O identificador do insumo não foi informado."
      })
    };
  }

  let corpo: Record<string, unknown>;

  try {
    corpo = JSON.parse(event.body ?? "");
  } catch {
    return {
      statusCode: 400,
      body: JSON.stringify({
        codigo: "REQUISICAO_INVALIDA",
        mensagem: "Corpo da requisição não é um JSON válido."
      })
    };
  }

  const encontrado = await colecao.findOne(
    { id: insumoId },
    { projection: { _id: 0 } }
  );

  if (!encontrado) {
    return {
      statusCode: 404,
      body: JSON.stringify({
        codigo: "INSUMO_NAO_ENCONTRADO",
        mensagem: "Insumo não encontrado."
      })
    };
  }

  const atual = encontrado as Record<string, unknown>;
  const alteracoes: Record<string, unknown> = {};

  if ("nome" in corpo) {
    const nome = typeof corpo.nome === "string" ? corpo.nome.trim() : "";
    if (nome.length < 2 || nome.length > 80) {
      return {
        statusCode: 422,
        body: JSON.stringify({
          codigo: "NOME_INVALIDO",
          mensagem: "O nome do insumo deve ter entre 2 e 80 caracteres."
        })
      };
    }
    alteracoes.nome = nome;
  }

  if ("quantidade" in corpo) {
    const quantidade = Number(corpo.quantidade);
    if (!Number.isFinite(quantidade) || quantidade < 0) {
      return {
        statusCode: 422,
        body: JSON.stringify({
          codigo: "QUANTIDADE_INVALIDA",
          mensagem: "A quantidade deve ser um número maior ou igual a zero."
        })
      };
    }
    if (atual.unidade === "UN" && !Number.isInteger(quantidade)) {
      return {
        statusCode: 422,
        body: JSON.stringify({
          codigo: "QUANTIDADE_INVALIDA",
          mensagem: "Insumos medidos em unidade não aceitam quantidade fracionada."
        })
      };
    }
    alteracoes.quantidade = quantidade;
  }

  if ("precoUnitarioCentavos" in corpo) {
    const preco = Number(corpo.precoUnitarioCentavos);
    if (!Number.isInteger(preco) || preco <= 0) {
      return {
        statusCode: 422,
        body: JSON.stringify({
          codigo: "PRECO_INVALIDO",
          mensagem: "O preço unitário deve ser um inteiro de centavos maior que zero."
        })
      };
    }
    alteracoes.precoUnitarioCentavos = preco;
  }

  if ("estoqueMinimo" in corpo) {
    const estoqueMinimo = Number(corpo.estoqueMinimo);
    if (!Number.isFinite(estoqueMinimo) || estoqueMinimo < 0) {
      return {
        statusCode: 422,
        body: JSON.stringify({
          codigo: "ESTOQUE_MINIMO_INVALIDO",
          mensagem: "O estoque mínimo deve ser um número maior ou igual a zero."
        })
      };
    }
    alteracoes.estoqueMinimo = estoqueMinimo;
  }

  if (Object.keys(alteracoes).length === 0) {
    return {
      statusCode: 422,
      body: JSON.stringify({
        codigo: "NENHUMA_ALTERACAO",
        mensagem: "Nenhum campo editável foi informado."
      })
    };
  }

  const quantidadeFinal = Number(alteracoes.quantidade ?? atual.quantidade);
  const precoFinal = Number(
    alteracoes.precoUnitarioCentavos ?? atual.precoUnitarioCentavos
  );
  const estoqueMinimoFinal = Number(
    alteracoes.estoqueMinimo ?? atual.estoqueMinimo
  );

  const atualizado = {
    ...atual,
    ...alteracoes,
    abaixoDoMinimo: quantidadeFinal < estoqueMinimoFinal,
    valorTotalCentavos: Math.round(quantidadeFinal * precoFinal),
    atualizadoEm: new Date().toISOString()
  };

  await colecao.replaceOne({ id: insumoId }, atualizado);

  return {
    statusCode: 200,
    body: JSON.stringify(atualizado)
  };
};
