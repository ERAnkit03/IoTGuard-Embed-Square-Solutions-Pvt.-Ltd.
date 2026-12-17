it('opens a machine from the grid', () => {
  cy.visit('/');
  cy.get('.tile', { timeout: 30000 }).first().click();
  cy.contains('Sensor readings');
});
