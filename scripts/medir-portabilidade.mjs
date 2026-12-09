#!/usr/bin/env node
/**
 * Mede o atributo "portabilidade" comparando o estado atual do repositório
 * com o commit congelado antes da troca do serviço de persistência.
 *
 * O número que interessa à pesquisa não é o total de linhas alteradas, e sim
 * onde elas caem: quanto da mudança atinge código que contém regra de negócio
 * e quanto fica contido na camada de infraestrutura.
 *
 * Execução: node scripts/medir-portabilidade.mjs [referencia]
 */
import { execSync } from "node:child_process";

function referenciaPadrao() {
  // A tag marca o commit congelado. Em um clone que não a tenha, o mesmo
  // commit é a ponta de main, então a medição continua reproduzível.
  for (const candidata of ["baseline-portabilidade", "origin/main", "main"]) {
    try {
      execSync(`git rev-parse --verify --quiet ${candidata}`, {
        stdio: ["ignore", "pipe", "ignore"]
      });
      return candidata;
    } catch {
      continue;
    }
  }
  throw new Error("Nenhuma referência de baseline encontrada.");
}

const REFERENCIA = process.argv[2] ?? referenciaPadrao();

// Classificação dos caminhos deste repositório.
const CATEGORIAS = [
  { nome: "Handlers", prefixos: ["src/handlers/"] },
  { nome: "Testes", prefixos: ["tests/"] },
  {
    nome: "Configuração",
    prefixos: [
      "package.json",
      "serverless.yml",
      ".dependency-cruiser.cjs",
      "tsconfig.json",
      "vitest.config.ts"
    ]
  }
];

// Fora da contagem. O lockfile reflete a árvore de dependências do
// gerenciador de pacotes, e os scripts e o README são instrumentação da
// pesquisa: nenhum dos dois é esforço de quem portou a aplicação.
const IGNORADOS = ["package-lock.json", "scripts/", "README.md"];

function diferencas(referencia) {
  const saida = execSync(`git diff --numstat ${referencia}..HEAD`, {
    encoding: "utf8"
  });

  return saida
    .split("\n")
    .filter((linha) => linha.trim() !== "")
    .map((linha) => {
      const [adicionadas, removidas, caminho] = linha.split("\t");
      return {
        caminho,
        adicionadas: Number(adicionadas) || 0,
        removidas: Number(removidas) || 0
      };
    })
    .filter((item) => !IGNORADOS.some((ign) => item.caminho.startsWith(ign)));
}

function categoriaDe(caminho) {
  const achada = CATEGORIAS.find((c) =>
    c.prefixos.some((p) => caminho.startsWith(p))
  );
  return achada ? achada.nome : "Outros";
}

const alteracoes = diferencas(REFERENCIA);

const porCategoria = new Map();
for (const { nome } of CATEGORIAS) {
  porCategoria.set(nome, { arquivos: 0, adicionadas: 0, removidas: 0 });
}

for (const item of alteracoes) {
  const nome = categoriaDe(item.caminho);
  if (!porCategoria.has(nome)) {
    porCategoria.set(nome, { arquivos: 0, adicionadas: 0, removidas: 0 });
  }
  const acumulado = porCategoria.get(nome);
  acumulado.arquivos += 1;
  acumulado.adicionadas += item.adicionadas;
  acumulado.removidas += item.removidas;
}

function soma(nomes) {
  return nomes.reduce(
    (total, nome) => {
      const c = porCategoria.get(nome) ?? {
        arquivos: 0,
        adicionadas: 0,
        removidas: 0
      };
      return {
        arquivos: total.arquivos + c.arquivos,
        linhas: total.linhas + c.adicionadas + c.removidas
      };
    },
    { arquivos: 0, linhas: 0 }
  );
}

const negocio = soma(["Handlers"]);
const infra = { arquivos: 0, linhas: 0 };
const testes = soma(["Testes"]);
const config = soma(["Configuração", "Outros"]);
const producao = soma(["Handlers"]);

console.log(`Portabilidade: troca do serviço de persistência`);
console.log(`Referência: ${REFERENCIA}\n`);

console.log("Por camada");
for (const [nome, c] of porCategoria) {
  console.log(
    `  ${nome.padEnd(16)} ${String(c.arquivos).padStart(2)} arquivo(s), ` +
      `${String(c.adicionadas + c.removidas).padStart(4)} linha(s)`
  );
}

console.log("\nConsolidado");
console.log(
  `  Código de produção: ${producao.arquivos} arquivo(s), ${producao.linhas} linha(s)`
);
console.log(
  `  Código com regra de negócio: ${negocio.arquivos} arquivo(s), ${negocio.linhas} linha(s)`
);
console.log(
  `  Infraestrutura isolada: ${infra.arquivos} arquivo(s), ${infra.linhas} linha(s)`
);
console.log(
  `  Testes: ${testes.arquivos} arquivo(s), ${testes.linhas} linha(s)`
);
console.log(
  `  Configuração: ${config.arquivos} arquivo(s), ${config.linhas} linha(s)`
);
