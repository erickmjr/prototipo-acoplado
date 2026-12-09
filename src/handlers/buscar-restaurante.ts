import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { MongoClient } from "mongodb";

const cliente = new MongoClient(
  process.env.MONGODB_URI ?? "mongodb://localhost:27017"
);
const colecao = cliente
  .db(process.env.MONGODB_DB ?? "crm")
  .collection(process.env.COLECAO_RESTAURANTES ?? "restaurantes");

export const handler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  const id = event.pathParameters?.id;

  if (!id) {
    return {
      statusCode: 400,
      body: JSON.stringify({
        codigo: "REQUISICAO_INVALIDA",
        mensagem: "O identificador do restaurante não foi informado."
      })
    };
  }

  const encontrado = await colecao.findOne({ id }, { projection: { _id: 0 } });

  if (!encontrado) {
    return {
      statusCode: 404,
      body: JSON.stringify({
        codigo: "RESTAURANTE_NAO_ENCONTRADO",
        mensagem: "Restaurante não encontrado."
      })
    };
  }

  return {
    statusCode: 200,
    body: JSON.stringify(encontrado)
  };
};
