# Ponto EA · Esthetic Aligner

Aplicativo para Windows que funciona sem internet. Ele cuida do controle de ponto, do fechamento do mês, da produtividade e da separação dos holerites.
Os dados ficam só no computador onde o app está instalado. A folha oficial continua sendo feita pela contabilidade.

## Instalar

Baixe o `.exe` mais recente em **Releases** (https://github.com/daawgarcia/ponto-ea/releases/latest) e dê dois cliques.
O instalador é gerado automaticamente pelo GitHub a cada atualização do `main` (workflow **Gerar instalador Windows**).
Se o Windows avisar "editor desconhecido", clique em **Mais informações** e depois em **Executar assim mesmo**.

## Rodar a partir do código (desenvolvimento)

1. Instale o **Node.js LTS** (nodejs.org), caso ainda não tenha.
2. Descompacte esta pasta, por exemplo em `Área de Trabalho\ponto-ea`.
3. Abra o terminal nessa pasta e rode:
   ```
   npm install
   npm start
   ```
4. Para gerar o instalador (`Ponto EA Setup.exe`), rode:
   ```
   npm run dist
   ```
   O instalador fica na pasta `dist`.

## Primeiros passos no app

1. **Importar ponto → Planilha de fechamento atual:** escolha a planilha `EA - FOLHA DE PONTO - SALÁRIOS`. O app monta o cadastro com setor, salário, prêmios, jornada (a da Fabiana Esturari vem certa, das 6h às 16h) e a produtividade do mês.
2. **Funcionários:** marque a situação de cada um:
   - Fabiana da Silva Soares e Priscila Sanches: **desligado**;
   - Kaue: **afastado**;
   - quem não bate ponto (por exemplo, gerente): marque **Não bate ponto**.

   Se puder, preencha o CPF. Com ele, os holerites são reconhecidos com mais segurança.
3. **Importar ponto → Ponto do relógio:** escolha o Excel do relógio (ou o arquivo AFD).
4. **Dias para conferir:** resolva as batidas faltando, as faltas e os atrasos longos. Você pode ajustar as batidas ou lançar uma ocorrência, como atestado ou férias.
5. **Produtividade:** confira os casos e as etapas do mês e marque o adicional de quem tem direito.
6. **Fechamento do mês:** confira os números e clique em **Exportar para Excel**.
7. **Holerites:** suba o PDF da contabilidade, confira a qual funcionário pertence cada página e clique em **Separar e salvar**.

## Regras do cálculo (iguais às da planilha)

- **Jornada padrão:** segunda a quinta, das 8h às 18h; sexta, das 8h às 17h. Cada pessoa pode ter uma jornada própria.
- **Tolerância de 10 minutos:** diferenças de até 10 minutos não contam. Acima disso, conta a diferença inteira. O valor pode ser mudado em Configurações.
- **O que entra na conta:** atraso na entrada, saída antes do horário, extra antes da entrada, extra depois da saída, e extras de sábado, domingo e feriado.
- **Saldo:** extras − atrasos − saídas antes. As faltas são contadas à parte.
- **Ocorrências que abonam** (atestado, férias, home office, licença, curso...): no dia, não geram falta nem atraso.
- **Batida faltando:** o dia aparece em "Dias para conferir".
- **Ajuste manual:** o app guarda a batida original do relógio, o ajuste, o motivo e quando foi feito. Na exportação, tudo isso vai na aba "Ajustes manuais".
- **Produtividade:**
  - operadores: R$ 15 por caso acima de 8 casos por dia útil;
  - preparadores: R$ 1 por etapa e R$ 2 por EA AIR ou EA MIO.

  Os valores podem ser mudados em Configurações.

## Produtividade direto do painel

Em **Produtividade**, escolha o período e clique em **Buscar do painel**. O app busca no painel de Produtividade os casos dos operadores e as etapas dos preparadores, e preenche as tabelas do mês. Depois, dá para corrigir qualquer número à mão. Os lançamentos repetidos que o painel encontra aparecem marcados ao lado do nome.

O endereço do painel e a chave de acesso ficam em **Configurações → Produtividade**. Se o nome de alguém no painel for muito diferente do cadastro, preencha **Nome no painel de Produtividade** no cadastro do funcionário.

## Importação automática

Em **Configurações → Importação automática**, escolha a pasta onde o programa do relógio salva o arquivo. O app confere essa pasta a cada X minutos e importa sozinho cada arquivo novo (.xlsx, .txt ou .afd).

A busca direta no relógio pela rede depende da marca e do modelo. Por enquanto, a tela do relógio só testa se ele responde no IP informado.

## Onde ficam os dados

Os dados ficam em `%APPDATA%\Ponto EA\dados.json`. O app faz uma cópia de segurança por dia na pasta `backups` e guarda as últimas 60.
Em **Configurações → Dados**, você pode salvar ou restaurar uma cópia a qualquer momento.

## Estrutura do código

- `main.js`: janela, gravação dos dados, pasta vigiada e teste do relógio.
- `preload.js`: ponte segura entre a janela e o Windows.
- `app/js/calc.js`: todas as regras de cálculo.
- `app/js/importers.js`: leitura do Excel do ponto, do AFD e da planilha atual.
- `app/js/holerites.js`: leitura e separação do PDF de holerites.
- `app/js/app.js`: telas.
- `app/vendor/`: bibliotecas embutidas (JSZip, pdf-lib, PDF.js). As licenças estão em `vendor/licencas`.
