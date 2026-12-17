-- Migração aditiva, sem alterar registros, credenciais LH ou identidades.
alter table public.tenants
 add column if not exists razao_social text not null default '' check (length(razao_social) <= 200),
 add column if not exists segmento text not null default '' check (length(segmento) <= 150),
 add column if not exists responsavel text not null default '' check (length(responsavel) <= 200),
 add column if not exists observacao text not null default '' check (length(observacao) <= 4000),
 add column if not exists email text not null default '' check (length(email) <= 254),
 add column if not exists telefone text not null default '' check (length(telefone) <= 40),
 add column if not exists whatsapp text not null default '' check (length(whatsapp) <= 40),
 add column if not exists site text not null default '' check (length(site) <= 500),
 add column if not exists linkedin text not null default '' check (length(linkedin) <= 500),
 add column if not exists cep text not null default '' check (length(cep) <= 20),
 add column if not exists logradouro text not null default '' check (length(logradouro) <= 250),
 add column if not exists numero text not null default '' check (length(numero) <= 30),
 add column if not exists complemento text not null default '' check (length(complemento) <= 150),
 add column if not exists bairro text not null default '' check (length(bairro) <= 150),
 add column if not exists cidade text not null default '' check (length(cidade) <= 150),
 add column if not exists uf text not null default '' check (length(uf) <= 60),
 add column if not exists pais text not null default '' check (length(pais) <= 100);
alter table public.finders
 add column if not exists nome_fantasia text not null default '' check (length(nome_fantasia) <= 200),
 add column if not exists cpf text not null default '' check (length(cpf) <= 20),
 add column if not exists cnpj text not null default '' check (length(cnpj) <= 24),
 add column if not exists responsavel text not null default '' check (length(responsavel) <= 200),
 add column if not exists whatsapp text not null default '' check (length(whatsapp) <= 40),
 add column if not exists site text not null default '' check (length(site) <= 500),
 add column if not exists linkedin text not null default '' check (length(linkedin) <= 500),
 add column if not exists cep text not null default '' check (length(cep) <= 20),
 add column if not exists logradouro text not null default '' check (length(logradouro) <= 250),
 add column if not exists numero text not null default '' check (length(numero) <= 30),
 add column if not exists complemento text not null default '' check (length(complemento) <= 150),
 add column if not exists bairro text not null default '' check (length(bairro) <= 150),
 add column if not exists cidade text not null default '' check (length(cidade) <= 150),
 add column if not exists uf text not null default '' check (length(uf) <= 60),
 add column if not exists pais text not null default '' check (length(pais) <= 100);
alter table public.contas
 add column if not exists email text not null default '' check (length(email) <= 254),
 add column if not exists whatsapp text not null default '' check (length(whatsapp) <= 40);
alter table public.finders add constraint finders_documento_tipo check ((tipo='PF' and cnpj='' and nome_fantasia='' and responsavel='') or (tipo='PJ' and cpf=''));
grant insert(nome_fantasia,cpf,cnpj,responsavel,whatsapp,site,linkedin,cep,logradouro,numero,complemento,bairro,cidade,uf,pais) on public.finders to authenticated;
grant update(nome_fantasia,cpf,cnpj,responsavel,whatsapp,site,linkedin,cep,logradouro,numero,complemento,bairro,cidade,uf,pais) on public.finders to authenticated;
-- Mantém o RPC legado de três argumentos. O novo usa atualização atômica.
create or replace function public.definir_dados_da_empresa(p_id uuid,p_nome text,p_cnpj text,p_dados jsonb)
returns public.tenants language plpgsql security definer set search_path='' as $f$
declare linha public.tenants;
begin
 if auth.uid() is null or not coalesce(public.sou_admin(),false) then raise exception 'Só quem administra edita empresas.' using errcode='42501'; end if;
 if p_dados is null or jsonb_typeof(p_dados) is distinct from 'object' then raise exception 'Dados inválidos' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(p_dados) k where k not in ('razao_social','segmento','responsavel','observacao','email','telefone','whatsapp','site','linkedin','cep','logradouro','numero','complemento','bairro','cidade','uf','pais')) then raise exception 'Campo não permitido' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(p_dados) x where jsonb_typeof(x.value) is distinct from 'string') then raise exception 'Dados inválidos' using errcode='22023';end if;
 if coalesce(btrim(p_nome),'')='' then raise exception 'A empresa precisa de um nome.';end if;
 update public.tenants set nome=btrim(p_nome),cnpj=coalesce(btrim(p_cnpj),''),razao_social=case when p_dados?'razao_social' then btrim(p_dados->>'razao_social') else razao_social end,
 segmento=case when p_dados?'segmento' then btrim(p_dados->>'segmento') else segmento end,
 responsavel=case when p_dados?'responsavel' then btrim(p_dados->>'responsavel') else responsavel end,
 observacao=case when p_dados?'observacao' then btrim(p_dados->>'observacao') else observacao end,
 email=case when p_dados?'email' then btrim(p_dados->>'email') else email end,
 telefone=case when p_dados?'telefone' then btrim(p_dados->>'telefone') else telefone end,
 whatsapp=case when p_dados?'whatsapp' then btrim(p_dados->>'whatsapp') else whatsapp end,
 site=case when p_dados?'site' then btrim(p_dados->>'site') else site end,
 linkedin=case when p_dados?'linkedin' then btrim(p_dados->>'linkedin') else linkedin end,
 cep=case when p_dados?'cep' then btrim(p_dados->>'cep') else cep end,
 logradouro=case when p_dados?'logradouro' then btrim(p_dados->>'logradouro') else logradouro end,
 numero=case when p_dados?'numero' then btrim(p_dados->>'numero') else numero end,
 complemento=case when p_dados?'complemento' then btrim(p_dados->>'complemento') else complemento end,
 bairro=case when p_dados?'bairro' then btrim(p_dados->>'bairro') else bairro end,
 cidade=case when p_dados?'cidade' then btrim(p_dados->>'cidade') else cidade end,
 uf=case when p_dados?'uf' then btrim(p_dados->>'uf') else uf end,
 pais=case when p_dados?'pais' then btrim(p_dados->>'pais') else pais end where id=p_id returning * into linha;
 if linha.id is null then raise exception 'Empresa não encontrada.';end if;
 return linha;
end $f$;
revoke all on function public.definir_dados_da_empresa(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.definir_dados_da_empresa(uuid,text,text,jsonb) to authenticated;
