-- Executar somente no ambiente de homologação, em transação com ROLLBACK.
insert into public.tenants(id,nome) values ('d0000000-0000-4000-8000-000000000001','Fixture cadastro A'),('d0000000-0000-4000-8000-000000000002','Fixture cadastro B');
select set_config('request.jwt.claim.sub',(select id::text from public.perfis where papel='admin' and ativo limit 1),true);
set local role authenticated;
do $t$ begin
 perform public.definir_dados_da_empresa('d0000000-0000-4000-8000-000000000001','Fixture cadastro A','', '{"email":"teste@example.invalid","whatsapp":"11999999999","site":"https://example.invalid","logradouro":"Rua Teste","razao_social":"Fixture A"}');
 if not exists(select 1 from public.tenants where id='d0000000-0000-4000-8000-000000000001' and email='teste@example.invalid' and logradouro='Rua Teste') then raise exception 'admin gravação';end if;
 perform public.definir_dados_da_empresa('d0000000-0000-4000-8000-000000000001','Fixture cadastro A','', '{"cidade":"Teste"}');
 if not exists(select 1 from public.tenants where id='d0000000-0000-4000-8000-000000000001' and email='teste@example.invalid') then raise exception 'preservação';end if;
 begin perform public.definir_dados_da_empresa('d0000000-0000-4000-8000-000000000001','Fixture cadastro A','', '{"ponte_chave":"bad"}');raise exception 'campo indevido aceito';exception when sqlstate '22023' then null;end;
 insert into public.finders(tenant_id,tipo,nome,cpf,whatsapp,site,logradouro) values ('d0000000-0000-4000-8000-000000000001','PF','Finder PF','12345678901','11999999999','https://example.invalid','Rua Teste');
 insert into public.finders(tenant_id,tipo,nome,cnpj,nome_fantasia,responsavel,email) values ('d0000000-0000-4000-8000-000000000001','PJ','Finder PJ','12345678000100','Fantasia','Contato','teste@example.invalid');
 if (select count(*) from public.finders where tenant_id='d0000000-0000-4000-8000-000000000001')<>2 then raise exception 'cadastro PF PJ';end if;
 begin update public.finders set cnpj='123' where nome='Finder PF' and tenant_id='d0000000-0000-4000-8000-000000000001';raise exception 'PF CNPJ aceito';exception when check_violation then null;end;
end $t$;
reset role;
select 'CADASTRO_COMPLETO_PASS' as resultado;
