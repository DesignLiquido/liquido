import { spawn, spawnSync } from 'child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

it('inicia o servidor pela CLI sem abrir o processo de observação', async () => {
    const projeto = await mkdtemp(join(tmpdir(), 'liquido-cli-'));
    let processo: ReturnType<typeof spawn> | undefined;
    let encerrado: Promise<void> | undefined;
    try {
        await mkdir(join(projeto, 'rotas'));
        await writeFile(join(projeto, 'configuracao.delprops'), [
            "liquido.arquetipo = 'rest'",
            'liquido.roteador.porta = 0',
        ].join('\n'));

        const raiz = resolve(__dirname, '../..');
        const servidor = spawn(process.execPath, [
            '-r', require.resolve('ts-node/register/transpile-only'),
            join(raiz, 'fontes', 'index.ts'), 'servidor', '--sem-observacao',
        ], {
            cwd: projeto,
            detached: process.platform !== 'win32',
            env: { ...process.env, TS_NODE_PROJECT: join(raiz, 'tsconfig.json'), LIQUIDO_OBSERVANDO: '0' },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        processo = servidor;
        encerrado = new Promise<void>((fechar) => servidor.once('close', () => fechar()));

        let saida = '';
        let erros = '';
        servidor.stderr.setEncoding('utf8').on('data', (trecho) => { erros += trecho; });
        await new Promise<void>((pronto, falhar) => {
            const prazo = setTimeout(() => falhar(new Error(`O servidor não iniciou.\n${saida}\n${erros}`)), 15000);
            servidor.once('error', (erro) => {
                clearTimeout(prazo);
                falhar(erro);
            });
            servidor.once('close', (codigo) => {
                clearTimeout(prazo);
                falhar(new Error(`O servidor encerrou com código ${codigo}.\n${saida}\n${erros}`));
            });
            servidor.stdout.setEncoding('utf8').on('data', (trecho) => {
                saida += trecho;
                if (saida.includes('Aplicação iniciada na porta 0')) {
                    clearTimeout(prazo);
                    pronto();
                }
            });
        });
        expect(saida).not.toContain('Observando mudanças');
    } finally {
        if (processo?.pid && processo.exitCode === null && processo.signalCode === null) {
            if (process.platform === 'win32') {
                spawnSync('taskkill', ['/pid', String(processo.pid), '/t', '/f']);
            } else {
                process.kill(-processo.pid, 'SIGTERM');
            }
        }
        await encerrado;
        await rm(projeto, { recursive: true, force: true });
    }
});
