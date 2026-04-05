export interface ITemplateRenderer {
  render(
    templateCode: string,
    variables: Record<string, string>,
  ): Promise<string>;
}
